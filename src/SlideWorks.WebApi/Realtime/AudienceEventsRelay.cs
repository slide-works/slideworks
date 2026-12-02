using System.Text.Json;
using System.Text.Json.Serialization;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime;

// Subscribes to the audience bus for every deck and forwards each event over the hub (J4, V5): audienceState and
// audienceEnded to audience:{deckId} (guests), joinedCount and readingIn to audience-watch:{deckId} (the owner). A poll's events are
// routed so nothing a guest may not see reaches a guest: pollControl, which carries counts and the correct answer, goes to
// audience-watch:{deckId} only; pollTally goes by its Target, Audience to audience:{deckId} and Results to
// poll-results:{roundId}, which only DeckHub.WatchPoll joins. SW-9's events (Q5, Q7) likewise: questionTally, which holds
// only questions another guest may see, goes to audience:{deckId}; questionControl, which holds every question, and
// reactions, which never reach a phone, go to audience-watch:{deckId} only. The relay routes and nothing more: what each
// event holds and how often it goes are its publisher's. An event of any other type has no route and is not sent.
// All go on the method "audienceEvent". A joinedCount goes at most once a second per deck across pods: the first goes at once,
// and a change inside the second waits for it to pass and sends the latest count then, so the owner always ends on the true
// number (see SendCountAsync).
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class AudienceEventsRelay(IAudienceEvents events, IHubContext<DeckHub> hub, IAudienceRoster roster, ILiveStore store, TimeProvider time, ILogger<AudienceEventsRelay> logger) : IHostedService, IDisposable
{
    private const string THROTTLE = "throttle";

    private static readonly TimeSpan _countInterval = TimeSpan.FromSeconds(1);

    private readonly Lock _gate = new();
    private readonly Dictionary<string, CountWindow> _windows = new(StringComparer.Ordinal);
    private IDisposable? _subscription;

    public Task StartAsync(CancellationToken cancellationToken)
    {
        _subscription = events.Subscribe(null, ForwardAsync);
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        Dispose();
        return Task.CompletedTask;
    }

    public void Dispose()
    {
        _subscription?.Dispose();
        lock (_gate)
        {
            foreach (var window in _windows.Values)
            {
                window.Timer?.Dispose();
            }
            _windows.Clear();
        }
    }

    private Task ForwardAsync(AudienceEvent audienceEvent) => audienceEvent switch
    {
        JoinedCount count => SendCountAsync(count),
        // Its pump already sends at most one a second per deck, so the relay doesn't hold it back.
        ReadingIn reading => SendAsync(DeckHub.AudienceWatchGroupName(reading.DeckId), reading),
        // A state goes only to the slide-state group of the language it was composed in (SW-883 D11); one with no group is
        // never sent anywhere, rather than to every guest.
        AudienceState state => SendAsync(state.Group ?? throw new InvalidOperationException("An audienceState has no slide-state group"), state),
        AudienceEnded => SendAsync(DeckHub.AudienceGroupName(audienceEvent.DeckId), audienceEvent),
        PollControl control => SendAsync(DeckHub.AudienceWatchGroupName(control.DeckId), control),
        PollTally tally => SendAsync(TallyGroup(tally), tally),
        QuestionTally tally => SendAsync(DeckHub.AudienceGroupName(tally.DeckId), tally),
        QuestionControl control => SendAsync(DeckHub.AudienceWatchGroupName(control.DeckId), control),
        ReactionsBurst burst => SendAsync(DeckHub.AudienceWatchGroupName(burst.DeckId), burst),
        WordCloudTally tally => SendAsync(OpenResponseGroup(tally.DeckId, tally.Target), tally),
        OpenTextTally tally => SendAsync(OpenResponseGroup(tally.DeckId, tally.Target), tally),
        // A caption goes to the one group it names (a guest language group or the watch group); one with no group is never sent.
        CaptionLine line => SendAsync(line.Group ?? throw new InvalidOperationException("A caption has no group"), line),
        // The room's state goes to every guest and the owner's screens.
        CaptionsState captions => SendCaptionsStateAsync(captions),
        _ => throw new InvalidOperationException($"No hub group for the audience event {audienceEvent.GetType().Name}"),
    };

    // A tally's Target names its group; a Target with no group is never sent anywhere, rather than to the guests.
    private static string TallyGroup(PollTally tally) => tally.Target switch
    {
        PollTallyTarget.Audience => DeckHub.AudienceGroupName(tally.DeckId),
        PollTallyTarget.Results => DeckHub.PollResultsGroupName(tally.Round),
        _ => throw new InvalidOperationException($"No hub group for the poll tally target {tally.Target}"),
    };

    // A word cloud's or open-text slide's Target names its group: the audience copy to the guests and the big screen, the
    // presenter copy, hidden entries included, to the presenter's screens.
    private static string OpenResponseGroup(string deckId, OpenResponseTarget target) => target switch
    {
        OpenResponseTarget.Audience => DeckHub.AudienceGroupName(deckId),
        OpenResponseTarget.Presenter => DeckHub.AudienceWatchGroupName(deckId),
        _ => throw new InvalidOperationException($"No hub group for the open-response target {target}"),
    };

    private Task SendAsync(string group, AudienceEvent audienceEvent)
        => hub.Clients.Group(group).SendAsync(DeckHub.AUDIENCE_EVENT_METHOD, Payload(audienceEvent));

    private async Task SendCaptionsStateAsync(CaptionsState state)
    {
        await SendAsync(DeckHub.AudienceGroupName(state.DeckId), state);
        await SendAsync(DeckHub.AudienceWatchGroupName(state.DeckId), state);
    }

    // The joined count goes at most once a second per deck across every pod: a pod sends only after it claims the deck's throttle
    // key (roster:<deck>:throttle, the time of the last send), and a pod that cannot claim keeps the event waiting and tries again
    // when the second is up. The count that goes is read from the roster after the claim, so whichever pod sends carries the
    // newest count it can see. A send that takes longer than the window can still land after the next pod's, so each count
    // carries the revision it was read at and the owner's screen ignores one that is lower than what it shows.
    private async Task SendCountAsync(JoinedCount count)
    {
        lock (_gate)
        {
            if (!_windows.TryGetValue(count.DeckId, out var window))
            {
                _windows[count.DeckId] = window = new CountWindow();
            }
            window.Waiting = count;
        }
        await TrySendAsync(count.DeckId);
    }

    private async Task TrySendAsync(string deckId)
    {
        lock (_gate)
        {
            if (!_windows.TryGetValue(deckId, out var window) || window.Waiting == null)
            {
                return;
            }
            window.Timer?.Dispose();
            window.Timer = null;
        }
        var wait = await ClaimAsync(deckId);
        JoinedCount waiting;
        lock (_gate)
        {
            if (!_windows.TryGetValue(deckId, out var window) || window.Waiting == null)
            {
                return;
            }
            if (wait != null)
            {
                window.Timer?.Dispose();
                window.Timer = time.CreateTimer(state => _ = FlushAsync((string)state!), deckId, wait.Value, Timeout.InfiniteTimeSpan);
                return;
            }
            // Cleared before the count is read: an event after this point waits for the next window, one before it is in the read.
            waiting = window.Waiting;
            window.Waiting = null;
        }
        await SendAsync(DeckHub.AudienceWatchGroupName(deckId), await CurrentAsync(waiting));
    }

    // Null when this pod now holds the deck's window, otherwise how long until it can try again.
    private async Task<TimeSpan?> ClaimAsync(string deckId)
    {
        var key = LiveKeys.Roster(deckId, THROTTLE);
        var now = time.GetUtcNow().ToUnixTimeMilliseconds();
        var last = await store.GetAsync<long>(key);
        if (last == null)
        {
            return await store.SetIfAbsentAsync(key, now, LiveKeys.AreaTtl) ? null : _countInterval;
        }
        var left = last.Value + (long)_countInterval.TotalMilliseconds - now;
        if (left > 0)
        {
            return TimeSpan.FromMilliseconds(left);
        }
        return await store.CompareAndSetAsync(key, last.Version, now, LiveKeys.AreaTtl) ? null : _countInterval;
    }

    // The roster's joined count for the deck's open session, with the revision it was read at. With no open session there is
    // nothing to read, so the event's own count goes, with no revision.
    private async Task<JoinedCount> CurrentAsync(JoinedCount count)
        => await AudienceRoster.OpenSessionAsync(store, count.DeckId) is { } sessionId && await roster.ReadJoinedAsync(sessionId) is { } read
            ? count with { Count = read.Count, Revision = read.Revision }
            : count;

    private async Task FlushAsync(string deckId)
    {
        try
        {
            await TrySendAsync(deckId);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogError(e, "Sending the joined count for deck {DeckId} failed", deckId);
        }
    }

    // Serialised as AudienceEvent so the "type" discriminator is written, with enums as camelCase strings like the hub's
    // own protocol.
    public static JsonElement Payload(AudienceEvent audienceEvent)
        => JsonSerializer.SerializeToElement(audienceEvent, _options);

    private static readonly JsonSerializerOptions _options = new(JsonSerializerOptions.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
    };

    private sealed class CountWindow
    {
        public JoinedCount? Waiting { get; set; }

        public ITimer? Timer { get; set; }
    }
}
