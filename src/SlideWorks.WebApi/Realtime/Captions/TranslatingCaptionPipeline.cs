using System.Collections.Concurrent;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Realtime.Captions;

// The real ICaptionPipeline (L2, L9). AcceptAsync only queues; a per-deck drain takes the segments in order.
// - A partial goes to the heard language's group only (D8). It is dropped when its line's final was already taken in.
// - A final goes to the owner's watch group as heard, to the heard language's group as heard, and to every other language
//   in ReadingAsync translated through ITranslator (Source Live), with the last 3 finals of the run as context. A final
//   whose translation did not come back as Translated is sent as heard with Translated false (D9). The languages of one final
//   translate in parallel and the next final is taken in at once, so one slow language holds back only its own group:
//   each group has a tail, and a send starts only after the group's earlier send ended, so seq order holds per group.
// - A send is dropped when the room is no longer live (paused or off) or is a different run by then.
// - ICaptionRecords gets one LineAsync per final and one DeliveryAsync per language group the final was sent to, the heard
//   language's group always among them (the watch group never has one). When LineAsync gives Guid.Empty (the store failed) no
//   delivery is recorded for the line; the captions are still sent.
// - When ReadingAsync throws, the final goes as heard to the watch group and the heard language's group only (an error is logged).
// - Stale seqs are the hub's to refuse (it moves the room's LastFinalSeq before it calls); the pipeline does not check them.
// - Memory is bounded: a deck's waiting segments plus its work in flight are capped (DeckCaptionQueue.MAX_PENDING), and a deck's queue is dropped
//   when its room goes Off or starts another run.
// Nothing logs caption text or translations: ids, lengths and timings only (SW-943 D18).
[RegisterSingleton(For = typeof(ICaptionPipeline))]
public sealed class TranslatingCaptionPipeline : ICaptionPipeline, IDisposable
{
    private readonly IAudienceEvents events;
    private readonly IAudienceRoster roster;
    private readonly ICaptionsRoom rooms;
    private readonly IServiceScopeFactory scopes;
    private readonly TimeProvider clock;
    private readonly ILogger<TranslatingCaptionPipeline> log;
    private readonly ConcurrentDictionary<string, DeckCaptionQueue> _decks = new(StringComparer.Ordinal);
    private readonly CancellationTokenSource _stop = new();
    private readonly CancellationToken _token;

    public TranslatingCaptionPipeline(
        IAudienceEvents events,
        IAudienceRoster roster,
        ICaptionsRoom rooms,
        IServiceScopeFactory scopes,
        TimeProvider clock,
        ILogger<TranslatingCaptionPipeline> log)
    {
        this.events = events;
        this.roster = roster;
        this.rooms = rooms;
        this.scopes = scopes;
        this.clock = clock;
        this.log = log;
        _token = _stop.Token;
        rooms.Changed += OnRoomChanged;
    }

    // What the pipeline holds for a deck: waiting segments, remembered finals, group tails; null when it holds nothing.
    public (int Pending, int Recent, int Tails)? FootprintOf(string deckId)
        => _decks.TryGetValue(deckId, out var queue) ? queue.Footprint : null;

    // The work a deck has in flight (segment being taken in, sends not ended); null when it holds nothing.
    public int? InFlightOf(string deckId) => _decks.TryGetValue(deckId, out var queue) ? queue.InFlight : null;

    public ValueTask AcceptAsync(string deckId, CaptionSegment segment, CaptionsRoomState room, CancellationToken cancellationToken)
    {
        var item = new PendingCaption(segment, room, clock.GetUtcNow());
        while (true)
        {
            var queue = _decks.GetOrAdd(deckId, _ => new DeckCaptionQueue());
            if (!queue.TryEnqueue(item, out var startDrain, out var droppedPartials, out var droppedFinals))
            {
                continue;
            }
            if (droppedPartials + droppedFinals > 0)
            {
                log.LogWarning("Caption queue of {DeckId} is over {Max}: dropped {Partials} partials and {Finals} finals", deckId, DeckCaptionQueue.MAX_PENDING, droppedPartials, droppedFinals);
            }
            if (startDrain)
            {
                _ = Task.Run(() => DrainAsync(deckId, queue), CancellationToken.None);
            }
            return ValueTask.CompletedTask;
        }
    }

    // Off or another run: the deck's queue, recent text and tails go now, not when a drain next looks.
    private void OnRoomChanged(string deckId, CaptionsRoomState state)
    {
        if (!_decks.TryGetValue(deckId, out var queue))
        {
            return;
        }
        if (state.State == CaptionsRunState.Off)
        {
            queue.Retire();
            _decks.TryRemove(new KeyValuePair<string, DeckCaptionQueue>(deckId, queue));
        }
        else if (queue.RunId != Guid.Empty && queue.RunId != state.RunId)
        {
            queue.Reset(state.RunId);
        }
    }

    public void Dispose()
    {
        rooms.Changed -= OnRoomChanged;
        _stop.Cancel();
        _stop.Dispose();
    }

    private async Task DrainAsync(string deckId, DeckCaptionQueue queue)
    {
        while (Next(deckId, queue) is { } item)
        {
            try
            {
                await TakeInAsync(deckId, queue, item);
            }
            catch (Exception exception) when (!_stop.IsCancellationRequested)
            {
                log.LogError(exception, "Caption {DeckId} seq {Seq} was not taken in", deckId, item.Segment.Seq);
            }
            catch (OperationCanceledException)
            {
                return;
            }
            finally
            {
                queue.EndWork();
            }
        }
    }

    private PendingCaption? Next(string deckId, DeckCaptionQueue queue)
    {
        var item = queue.Next(() => rooms.Current(deckId).State == CaptionsRunState.Off);
        if (item == null && queue.Retired)
        {
            _decks.TryRemove(new KeyValuePair<string, DeckCaptionQueue>(deckId, queue));
        }
        return item;
    }

    private async Task TakeInAsync(string deckId, DeckCaptionQueue queue, PendingCaption item)
    {
        var segment = item.Segment;
        var runId = item.Room.RunId;
        if (Obsolete(deckId, runId, segment))
        {
            return;
        }
        if (runId != queue.RunId)
        {
            queue.StartRun(runId);
        }
        if (segment.Kind == CaptionKind.Partial)
        {
            Send(deckId, queue, runId, AudienceSlideGroups.Name(deckId, segment.Lang), segment.Lang, Task.FromResult(Heard(segment)), segment, null);
            return;
        }

        queue.LastFinalSeq = segment.Seq;
        var recent = queue.Recent;
        queue.Remember(segment.Text);
        var recording = RecordLineAsync(deckId, item);
        var reading = await ReadingAsync(deckId);
        var lineId = await recording;
        if (Obsolete(deckId, runId, segment))
        {
            return;
        }
        Guid? delivered = lineId == Guid.Empty ? null : lineId;

        Send(deckId, queue, runId, DeckHub.AudienceWatchGroupName(deckId), segment.Lang, Task.FromResult(Heard(segment)), segment, null);
        Send(deckId, queue, runId, AudienceSlideGroups.Name(deckId, segment.Lang), segment.Lang, Task.FromResult(Heard(segment)), segment, delivered);
        foreach (var language in reading.Where(code => !string.Equals(code, segment.Lang, StringComparison.Ordinal)))
        {
            Send(deckId, queue, runId, AudienceSlideGroups.Name(deckId, language), language, TranslateAsync(deckId, segment, language, recent), segment, delivered);
        }
    }

    // True when the room is no longer in the run the item was accepted in: the item is dropped, whatever it already did.
    private bool Obsolete(string deckId, Guid runId, CaptionSegment segment)
    {
        if (rooms.Current(deckId).RunId == runId)
        {
            return false;
        }
        log.LogInformation("Caption {DeckId} seq {Seq} was dropped: its run ended", deckId, segment.Seq);
        return true;
    }

    private async Task<IReadOnlyList<string>> ReadingAsync(string deckId)
    {
        try
        {
            return [.. (await roster.ReadingAsync(deckId)).Select(count => count.Code).Distinct(StringComparer.Ordinal)];
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogError(exception, "Reading languages of {DeckId} were not read: the final goes as heard only", deckId);
            return [];
        }
    }

    private static CaptionTranslation Heard(CaptionSegment segment)
        => new(segment.Text, true, TranslationOutcome.Translated, null, 0);

    private async Task<Guid> RecordLineAsync(string deckId, PendingCaption item)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<ICaptionRecords>().LineAsync(deckId, item.Segment, item.Room, item.ReceivedAt, _token);
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogError(exception, "Caption line {DeckId} seq {Seq} was not recorded", deckId, item.Segment.Seq);
            return Guid.Empty;
        }
    }

    // Translates the final into one language. It never throws but for shutdown: whatever goes wrong comes back as a
    // translation that is not one (D9), with the outcome for the delivery row.
    private async Task<CaptionTranslation> TranslateAsync(string deckId, CaptionSegment segment, string to, IReadOnlyList<string> recent)
    {
        var started = clock.GetTimestamp();
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var context = await scope.ServiceProvider.GetRequiredService<ICaptionContextBuilder>()
                .BuildAsync(deckId, segment.Slide, segment.Lang, to, recent, _token);
            var result = await scope.ServiceProvider.GetRequiredService<ITranslator>()
                .TranslateAsync(new TranslationRequest(segment.Text, segment.Lang, to, context, TranslationSource.Live), _token);
            var ms = (int)clock.GetElapsedTime(started).TotalMilliseconds;
            if (result.Outcome == TranslationOutcome.Translated && !string.IsNullOrWhiteSpace(result.Text))
            {
                return new CaptionTranslation(result.Text, true, TranslationOutcome.Translated, result.ModelId, ms);
            }
            var outcome = result.Outcome == TranslationOutcome.Translated ? TranslationOutcome.Unreachable : result.Outcome;
            log.LogInformation("Caption {DeckId} seq {Seq} to {To} was not translated: {Outcome}", deckId, segment.Seq, to, outcome);
            return new CaptionTranslation(segment.Text, false, outcome, result.ModelId, ms);
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogWarning(exception, "Caption {DeckId} seq {Seq} to {To} failed to translate", deckId, segment.Seq, to);
            return new CaptionTranslation(segment.Text, false, TranslationOutcome.Unreachable, null, (int)clock.GetElapsedTime(started).TotalMilliseconds);
        }
    }

    // Appends a send to the group's tail: it waits for the translation and for the group's earlier send, then publishes.
    // lang is the group's language; lineId is the line to record a delivery row for, or null for none.
    private void Send(string deckId, DeckCaptionQueue queue, Guid runId, string group, string lang, Task<CaptionTranslation> translation, CaptionSegment segment, Guid? lineId)
    {
        queue.BeginWork();
        queue.SetTail(group, SendAsync(deckId, queue, runId, group, lang, queue.TailOf(group), translation, segment, lineId));
    }

    private async Task SendAsync(string deckId, DeckCaptionQueue queue, Guid runId, string group, string lang, Task before, Task<CaptionTranslation> translation, CaptionSegment segment, Guid? lineId)
    {
        try
        {
            var translated = await translation;
            await before;
            if (segment.Kind == CaptionKind.Partial && segment.Seq <= queue.LastFinalSeq)
            {
                return;
            }
            var room = rooms.Current(deckId);
            if (room.State is not (CaptionsRunState.Live or CaptionsRunState.Reconnecting) || room.RunId != runId)
            {
                log.LogInformation("Caption {DeckId} seq {Seq} was not sent: the room is {State}", deckId, segment.Seq, room.State);
                return;
            }
            var line = new CaptionLine(deckId, segment.Seq, segment.Kind, lang, segment.Lang, translated.Text, translated.Translated, segment.Slide) { Group = group };
            var sent = clock.GetTimestamp();
            await events.PublishAsync(line);
            var sendMs = (int)clock.GetElapsedTime(sent).TotalMilliseconds;
            if (lineId is { } recorded)
            {
                _ = RecordDeliveryAsync(recorded, lang, translated, sendMs);
            }
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogError(exception, "Caption {DeckId} seq {Seq} was not sent to a group", deckId, segment.Seq);
        }
        catch (OperationCanceledException)
        {
            // Shutting down: nothing more is sent.
        }
        finally
        {
            queue.EndWork();
        }
    }

    private async Task RecordDeliveryAsync(Guid lineId, string lang, CaptionTranslation translated, int sendMs)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<ICaptionRecords>()
                .DeliveryAsync(lineId, lang, translated.Outcome, translated.ModelId, translated.TranslateMs, sendMs, _token);
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogError(exception, "A caption delivery to {Lang} was not recorded", lang);
        }
        catch (OperationCanceledException)
        {
            // Shutting down.
        }
    }
}
