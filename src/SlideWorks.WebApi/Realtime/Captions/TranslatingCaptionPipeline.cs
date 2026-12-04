using System.Collections.Concurrent;
using Agoda.IoC.Core;
using SlideWorks.Core.Captions;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.LiveSpeech.Corrections;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime.Captions;

// The real ICaptionPipeline (L2, L9). AcceptAsync only queues; a per-deck drain takes the segments in order.
// - A partial goes, raw, to the heard language's group (D8). It is dropped when its line's final was already taken in.
// - A partial is also translated (SW-1354) for every other reading language, and for the watch group when the screen captions
//   language is not the heard one, at most once per PartialTranslationSettings.IntervalMs per deck and never while the deck's
//   last partial translation is still in flight: the newest partial then wins and the ones in between are not translated. A
//   partial whose translation did not come back as Translated is not sent (a final is, as heard). Partials are never cleaned,
//   stored, recorded or revised. The watch group gets the partial raw when the screen shows the heard language (SW-1260), and
//   also whenever partial translation is off (IntervalMs 0); a partial the throttle holds back reaches the other groups not at all.
// - A final is cleaned first (C8). The deck's corrections are read; when ICaptionCleaner is Enabled the line goes to it with the slide's
//   lines and the window (the run's last 20 finals as sent, at most 1,500 characters, oldest dropped first), raced against
//   CleanupOptions.TimeoutMs on TimeProvider. Cleaned and Unchanged give the cleaner's text; Empty drops the line (no sends, not
//   remembered); Off, Failed, TimedOut and a lost race give the heard text with the corrections applied. The text rules then run; a
//   line left empty is dropped. The cleanup is awaited inside the deck's serial drain, so the next phrase's partials and final wait
//   behind it, at most TimeoutMs. The outcome is recorded on the line row when the cleaner was Enabled. What follows (watch group,
//   heard group, translation) uses the text that is left.
// - A lost race does not cancel the cleaner: it runs on up to its own LateMs. When it then returns Cleaned with text (after the text
//   rules) different from what was sent, in a run that is still live, the line goes again as Revision 1 to every group it went to
//   (translated again for each reading language), through the same group tails, with no new delivery rows. The history gets each
//   revised language line and the cleanup is recorded again. Any other late result sends nothing.
// - A final goes to the heard language's group as heard, and to every other language in ReadingAsync translated through
//   ITranslator (Source Live), with the last 3 finals of the run as context. It goes to the owner's watch group (the big screen)
//   in the deck's screen captions language (IScreenCaptions): as heard when that is null or the heard language, else that
//   language's translation, the same one its guests get when they read it, else one of its own. Each final sent to a language group
//   (never the watch group, never a partial) is added to ICaptionHistory before it is published, both under the deck's captions gate. A final
//   whose translation did not come back as Translated is sent as heard with Translated false (D9). The languages of one final
//   translate in parallel and the next final is taken in at once, so one slow language holds back only its own group:
//   each group has a tail, and a send starts only after the group's earlier send ended, so seq order holds per group.
// - A send is dropped when the room is no longer live (paused or off) or is a different run by then.
// - ICaptionRecords gets one LineAsync per final and one DeliveryAsync per language group the final was sent to, the heard
//   language's group always among them (the watch group never has one). When LineAsync gives Guid.Empty (the store failed) no
//   delivery is recorded for the line; the captions are still sent.
// - When ReadingAsync throws, the final goes to the watch group and the heard language's group only (an error is logged). When
//   the screen captions language cannot be read, the watch group gets the final as heard.
// - Stale seqs are the hub's to refuse (it moves the room's LastFinalSeq before it calls); the pipeline does not check them.
// - Memory is bounded: a deck's waiting segments plus its work in flight are capped (DeckCaptionQueue.MAX_PENDING), and a deck's queue is dropped
//   when its room goes Off or starts another run (CaptionsRoomChanged, from any pod).
// - While the admin's caption debug switch is on (ICaptionDebug, read with each translation), a translated line also carries
//   Source, the text it was translated from, so the screens can show the two side by side.
// Nothing logs caption text or translations: ids, lengths and timings only (SW-943 D18).
[RegisterSingleton(For = typeof(ICaptionPipeline))]
public sealed class TranslatingCaptionPipeline : ICaptionPipeline, IDisposable
{
    private readonly IAudienceEvents events;
    private readonly IAudienceRoster roster;
    private readonly ICaptionsRoom rooms;
    private readonly IServiceScopeFactory scopes;
    private readonly TimeProvider clock;
    private readonly IDeckCorrections corrections;
    private readonly ICaptionCleaner cleaner;
    private readonly ICaptionHistory history;
    private readonly ICaptionsDeckGate gate;
    private readonly IDisposable _roomChanges;
    private readonly CleanupOptions cleanup;
    private readonly PartialTranslationSettings partials;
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
        IDeckCorrections corrections,
        ICaptionCleaner cleaner,
        CleanupSettings cleanupSettings,
        PartialTranslationSettings partials,
        ICaptionHistory history,
        ICaptionsDeckGate gate,
        IPodSignals signals,
        ILogger<TranslatingCaptionPipeline> log)
    {
        this.events = events;
        this.roster = roster;
        this.rooms = rooms;
        this.scopes = scopes;
        this.clock = clock;
        this.corrections = corrections;
        this.cleaner = cleaner;
        this.history = history;
        this.gate = gate;
        cleanup = cleanupSettings.Options;
        this.partials = partials;
        this.log = log;
        _token = _stop.Token;
        _roomChanges = signals.Subscribe<CaptionsRoomChanged>(OnRoomChanged);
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

    // Off or another run, on any pod: the deck's queue, recent text and tails go now, not when a drain next looks. The queue lives
    // on the pod the speaker sent to (pod-local plumbing), so only that pod has one to drop. After a hand-over to another pod the
    // new pod's queue starts fresh: its cleanup window (the run's last finals) begins empty, which only costs the first lines some context.
    private async Task OnRoomChanged(CaptionsRoomChanged changed)
    {
        var deckId = changed.DeckId;
        if (!_decks.TryGetValue(deckId, out var queue))
        {
            return;
        }
        var state = await rooms.CurrentAsync(deckId);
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
        _roomChanges.Dispose();
        _stop.Cancel();
        _stop.Dispose();
    }

    private async Task DrainAsync(string deckId, DeckCaptionQueue queue)
    {
        while (true)
        {
            if (queue.Next() is not { } item)
            {
                if (await EndedAsync(deckId, queue))
                {
                    return;
                }
                continue;
            }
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

    // Nothing is waiting: reads the room, then ends the drain unless a segment came in meanwhile. False: drain on.
    private async Task<bool> EndedAsync(string deckId, DeckCaptionQueue queue)
    {
        var off = (await rooms.CurrentAsync(deckId)).State == CaptionsRunState.Off;
        if (!queue.TryEndDrain(off))
        {
            return false;
        }
        if (queue.Retired)
        {
            _decks.TryRemove(new KeyValuePair<string, DeckCaptionQueue>(deckId, queue));
        }
        return true;
    }

    private async Task TakeInAsync(string deckId, DeckCaptionQueue queue, PendingCaption item)
    {
        var segment = item.Segment;
        var runId = item.Room.RunId;
        if (await ObsoleteAsync(deckId, runId, segment))
        {
            return;
        }
        if (runId != queue.RunId)
        {
            queue.StartRun(runId);
        }
        if (segment.Kind == CaptionKind.Partial)
        {
            await TakeInPartialAsync(deckId, queue, runId, segment);
            return;
        }

        queue.LastFinalSeq = segment.Seq;
        var recent = queue.Recent;
        var window = queue.Window;
        var recording = RecordLineAsync(deckId, item);
        var (text, cleaned, late) = await CleanAsync(deckId, segment, window);
        var reading = text.Length > 0 ? await ReadingAsync(deckId) : [];
        var screen = text.Length > 0 ? await ScreenLanguageAsync(deckId) : null;
        var lineId = await recording;
        if (cleaned != null)
        {
            _ = RecordCleanupAsync(lineId, cleaned);
        }
        if (text.Length == 0 || await ObsoleteAsync(deckId, runId, segment))
        {
            return;
        }
        queue.Remember(text);
        var final = segment with { Text = text };
        Guid? delivered = lineId == Guid.Empty ? null : lineId;

        IReadOnlyList<string> context = [.. recent.TakeLast(CaptionContextBuilder.MAX_RECENT_FINALS)];
        SendFinal(deckId, queue, runId, final, reading, screen, context, delivered, 0);
        if (late != null)
        {
            _ = ReviseAsync(deckId, queue, runId, final, text, lineId, reading, screen, context, late);
        }
    }

    // A partial: raw to the heard group, and translated to the other reading languages and a screen in another language when the
    // throttle lets it (see the header). The throttle is let go once every translation of this partial has ended.
    private async Task TakeInPartialAsync(string deckId, DeckCaptionQueue queue, Guid runId, CaptionSegment segment)
    {
        var heard = Task.FromResult(Heard(segment.Text));
        var watch = DeckHub.AudienceWatchGroupName(deckId);
        var interval = clock.TimestampFrequency * partials.IntervalMs / 1000;
        if (!partials.Enabled || !queue.TryStartPartialTranslation(clock.GetTimestamp(), interval))
        {
            if (!partials.Enabled || !queue.TryGetScreen(out var known) || ShowsHeard(known, segment.Lang))
            {
                Send(deckId, queue, runId, watch, segment.Lang, heard, segment, null);
            }
            Send(deckId, queue, runId, AudienceSlideGroups.Name(deckId, segment.Lang), segment.Lang, heard, segment, null);
            return;
        }

        var translations = new Dictionary<string, Task<CaptionTranslation>>(StringComparer.Ordinal);
        var throttled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            var reading = await ReadingAsync(deckId);
            var screen = await ScreenLanguageAsync(deckId);
            queue.SetScreen(screen);
            IReadOnlyList<string> context = [.. queue.Recent.TakeLast(CaptionContextBuilder.MAX_RECENT_FINALS)];
            foreach (var language in reading.Where(code => !string.Equals(code, segment.Lang, StringComparison.Ordinal)))
            {
                translations[language] = TranslateAsync(deckId, segment, language, context);
            }
            if (ShowsHeard(screen, segment.Lang))
            {
                Send(deckId, queue, runId, watch, segment.Lang, heard, segment, null);
            }
            else
            {
                if (!translations.ContainsKey(screen!))
                {
                    translations[screen!] = TranslateAsync(deckId, segment, screen!, context);
                }
                Send(deckId, queue, runId, watch, screen!, AfterThrottle(throttled.Task, translations[screen!]), segment, null);
            }
            Send(deckId, queue, runId, AudienceSlideGroups.Name(deckId, segment.Lang), segment.Lang, heard, segment, null);
            foreach (var language in reading.Where(translations.ContainsKey))
            {
                Send(deckId, queue, runId, AudienceSlideGroups.Name(deckId, language), language, AfterThrottle(throttled.Task, translations[language]), segment, null);
            }
        }
        finally
        {
            _ = EndPartialTranslationAsync(queue, [.. translations.Values], throttled);
        }
    }

    // Lets the deck's next partial translation start once every translation of this partial has ended, and only then lets
    // their sends go (through AfterThrottle), so a translated partial is never published while its throttle is still held.
    private static async Task EndPartialTranslationAsync(DeckCaptionQueue queue, IReadOnlyList<Task<CaptionTranslation>> translations, TaskCompletionSource throttled)
    {
        try
        {
            await Task.WhenAll(translations);
        }
        catch (OperationCanceledException)
        {
            // Shutting down.
        }
        finally
        {
            queue.EndPartialTranslation();
            throttled.TrySetResult();
        }
    }

    private static async Task<CaptionTranslation> AfterThrottle(Task throttled, Task<CaptionTranslation> translation)
    {
        await throttled;
        return await translation;
    }

    private static bool ShowsHeard(string? screen, string heard)
        => screen is null || string.Equals(screen, heard, StringComparison.Ordinal);

    // Sends a final to the watch group in the screen language, to the heard language's group as heard, and to each other reading
    // language translated. A reading language's translation is shared with the watch group when the screen shows that language.
    private void SendFinal(string deckId, DeckCaptionQueue queue, Guid runId, CaptionSegment final, IReadOnlyList<string> reading, string? screen, IReadOnlyList<string> context, Guid? delivered, int revision)
    {
        var heard = Task.FromResult(Heard(final.Text));
        var translations = new Dictionary<string, Task<CaptionTranslation>>(StringComparer.Ordinal);
        foreach (var language in reading.Where(code => !string.Equals(code, final.Lang, StringComparison.Ordinal)))
        {
            translations[language] = TranslateAsync(deckId, final, language, context);
        }
        if (screen is null || string.Equals(screen, final.Lang, StringComparison.Ordinal))
        {
            Send(deckId, queue, runId, DeckHub.AudienceWatchGroupName(deckId), final.Lang, heard, final, null, revision);
        }
        else
        {
            var onScreen = translations.TryGetValue(screen, out var shared) ? shared : TranslateAsync(deckId, final, screen, context);
            Send(deckId, queue, runId, DeckHub.AudienceWatchGroupName(deckId), screen, onScreen, final, null, revision);
        }
        Send(deckId, queue, runId, AudienceSlideGroups.Name(deckId, final.Lang), final.Lang, heard, final, delivered, revision);
        foreach (var (language, translation) in translations)
        {
            Send(deckId, queue, runId, AudienceSlideGroups.Name(deckId, language), language, translation, final, delivered, revision);
        }
    }

    // Waits for the cleaner that lost the race. A late Cleaned text that differs from what was sent, while the run is still live, goes
    // again as Revision 1 to the groups the line went to. Nothing else is sent. Never throws.
    private async Task ReviseAsync(string deckId, DeckCaptionQueue queue, Guid runId, CaptionSegment sent, string sentText, Guid lineId, IReadOnlyList<string> reading, string? screen, IReadOnlyList<string> recent, Task<CleanupResult> late)
    {
        try
        {
            var result = await late;
            if (result.Outcome != CleanupOutcome.Cleaned || result.Text.Length == 0)
            {
                return;
            }
            var text = CaptionTextRules.Apply(result.Text, sent.Lang);
            if (text.Length == 0 || string.Equals(text, sentText, StringComparison.Ordinal))
            {
                return;
            }
            var room = await rooms.CurrentAsync(deckId);
            if (room.State is not (CaptionsRunState.Live or CaptionsRunState.Reconnecting) || room.RunId != runId || queue.RunId != runId || queue.Retired)
            {
                log.LogInformation("Caption {DeckId} seq {Seq} late cleanup was not sent: the run ended", deckId, sent.Seq);
                return;
            }
            SendFinal(deckId, queue, runId, sent with { Text = text }, reading, screen, recent, null, 1);
            _ = RecordCleanupAsync(lineId, result);
        }
        catch (OperationCanceledException)
        {
            // Shutting down, or the cleaner gave up: nothing is sent.
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogError(exception, "Caption {DeckId} seq {Seq} late cleanup failed", deckId, sent.Seq);
        }
    }

    // The text a final goes out with, and how cleanup ended (null when the cleaner is not Enabled, so nothing is recorded).
    // "" means drop the line. Throws only for shutdown.
    private async Task<(string Text, CleanupResult? Result, Task<CleanupResult>? Late)> CleanAsync(string deckId, CaptionSegment segment, IReadOnlyList<string> recent)
    {
        var list = await corrections.ForDeckAsync(deckId, _token);
        CleanupResult? result = null;
        Task<CleanupResult>? late = null;
        if (cleaner.Enabled)
        {
            (result, late) = await RaceCleanerAsync(deckId, segment, recent, list);
        }
        var text = result?.Outcome switch
        {
            CleanupOutcome.Cleaned or CleanupOutcome.Unchanged => result.Text,
            CleanupOutcome.Empty => "",
            _ => CorrectionRules.Apply(segment.Text, list),
        };
        return (text.Length == 0 ? "" : CaptionTextRules.Apply(text, segment.Lang), result, late);
    }

    // Late is the cleaner's call when the race was lost: it is not cancelled, it ends by itself at LateMs.
    private async Task<(CleanupResult Result, Task<CleanupResult>? Late)> RaceCleanerAsync(string deckId, CaptionSegment segment, IReadOnlyList<string> recent, IReadOnlyList<DeckCorrection> list)
    {
        var started = clock.GetTimestamp();
        using var wait = CancellationTokenSource.CreateLinkedTokenSource(_token);
        try
        {
            IReadOnlyList<string> slideLines;
            await using (var scope = scopes.CreateAsyncScope())
            {
                slideLines = (await scope.ServiceProvider.GetRequiredService<ICaptionContextBuilder>()
                    .BuildAsync(deckId, segment.Slide, segment.Lang, segment.Lang, recent, _token)).SlideLines;
            }
            var timer = Task.Delay(TimeSpan.FromMilliseconds(cleanup.TimeoutMs), clock, wait.Token);
            var cleaning = cleaner.CleanAsync(new CleanupRequest(segment.Text, segment.Lang, slideLines, recent, list), _token);
            var first = await Task.WhenAny(cleaning, timer);
            _token.ThrowIfCancellationRequested();
            if (first == cleaning)
            {
                await wait.CancelAsync();
                return (await cleaning, null);
            }
            _ = cleaning.ContinueWith(static task => _ = task.Exception, CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
            log.LogInformation("Caption {DeckId} seq {Seq} cleanup lost the {TimeoutMs} ms race", deckId, segment.Seq, cleanup.TimeoutMs);
            return (new CleanupResult(CleanupOutcome.TimedOut, segment.Text, cleanup.ModelId, cleanup.TimeoutMs), cleaning);
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogWarning(exception, "Caption {DeckId} seq {Seq} cleanup failed", deckId, segment.Seq);
            return (new CleanupResult(CleanupOutcome.Failed, segment.Text, cleanup.ModelId, (int)clock.GetElapsedTime(started).TotalMilliseconds), null);
        }
    }

    private async Task RecordCleanupAsync(Guid lineId, CleanupResult result)
    {
        if (lineId == Guid.Empty)
        {
            return;
        }
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<ICaptionRecords>().CleanupAsync(lineId, result, _token);
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogError(exception, "A caption cleanup was not recorded");
        }
    }

    // True when the room is no longer in the run the item was accepted in: the item is dropped, whatever it already did.
    private async Task<bool> ObsoleteAsync(string deckId, Guid runId, CaptionSegment segment)
    {
        if ((await rooms.CurrentAsync(deckId)).RunId == runId)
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

    // The language the big screen shows captions in, or null for as heard (also when it cannot be read: logged).
    private async Task<string?> ScreenLanguageAsync(string deckId)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            return (await scope.ServiceProvider.GetRequiredService<IScreenCaptions>().ForDeckAsync(deckId, _token)).Language;
        }
        catch (Exception exception) when (!_stop.IsCancellationRequested)
        {
            log.LogError(exception, "Screen captions language of {DeckId} was not read: the big screen gets the final as heard", deckId);
            return null;
        }
    }

    private static CaptionTranslation Heard(string text)
        => new(text, true, TranslationOutcome.Translated, null, 0);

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
                var debug = await scope.ServiceProvider.GetRequiredService<ICaptionDebug>().IsOnAsync(_token);
                return new CaptionTranslation(result.Text, true, TranslationOutcome.Translated, result.ModelId, ms) { Source = debug ? segment.Text : null };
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
    private void Send(string deckId, DeckCaptionQueue queue, Guid runId, string group, string lang, Task<CaptionTranslation> translation, CaptionSegment segment, Guid? lineId, int revision = 0)
    {
        queue.BeginWork();
        queue.Chain(group, before => SendAsync(deckId, queue, runId, group, lang, before, translation, segment, lineId, revision));
    }

    private async Task SendAsync(string deckId, DeckCaptionQueue queue, Guid runId, string group, string lang, Task before, Task<CaptionTranslation> translation, CaptionSegment segment, Guid? lineId, int revision)
    {
        try
        {
            var translated = await translation;
            await before;
            if (segment.Kind == CaptionKind.Partial && (segment.Seq <= queue.LastFinalSeq || !translated.Translated))
            {
                return;
            }
            var line = new CaptionLine(deckId, segment.Seq, segment.Kind, lang, segment.Lang, translated.Text, translated.Translated, segment.Slide) { Group = group, Revision = revision, Source = translated.Source };
            var stored = segment.Kind == CaptionKind.Final && group != DeckHub.AudienceWatchGroupName(deckId);
            int sendMs;
            if (stored)
            {
                // History first, then the live event, both under the deck's captions gate: a guest joining on any pod reads the
                // catch-up under the same gate, so it sees the line either in the history it reads or as the event that follows.
                await using (await gate.LockAsync(deckId))
                {
                    if (!await IsSendableAsync(deckId, runId, segment))
                    {
                        return;
                    }
                    await history.AddAsync(line, runId);
                    sendMs = await PublishTimedAsync(line);
                }
            }
            else
            {
                if (!await IsSendableAsync(deckId, runId, segment))
                {
                    return;
                }
                sendMs = await PublishTimedAsync(line);
            }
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

    private async Task<int> PublishTimedAsync(CaptionLine line)
    {
        var sent = clock.GetTimestamp();
        await events.PublishAsync(line);
        return (int)clock.GetElapsedTime(sent).TotalMilliseconds;
    }

    private async Task<bool> IsSendableAsync(string deckId, Guid runId, CaptionSegment segment)
    {
        var room = await rooms.CurrentAsync(deckId);
        if (room.State is CaptionsRunState.Live or CaptionsRunState.Reconnecting && room.RunId == runId)
        {
            return true;
        }
        log.LogInformation("Caption {DeckId} seq {Seq} was not sent: the room is {State}", deckId, segment.Seq, room.State);
        return false;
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
