using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Translations;

namespace SlideWorks.WebApi.Realtime;

// The one publisher of ReadingIn (SW-886 K11): the first change on a deck goes at once, then at most one event per deck per
// second, always with the latest counts (PollTallyPump's pattern). Changed only marks the deck and decides its timing under
// the pump's lock, with no await, so a hub call never waits on a read or a publish. A deck's window opens with a publish and
// a timer for the second after it; when the timer fires, a change marked meanwhile is published and the window runs another
// second, else the window closes and the next change goes at once again.
//
// Publishes run one at a time per deck, in the order they were started, and each reads the counts when it runs, so the last
// one carries the latest. A publish opens its own scope, because the deck's sessions and settings are read per request. It
// publishes nothing for a deck that is not live. With translations off it publishes counts: null only when the last event it
// sent for the deck carried counts (they were just turned off); a deck that never had them on hears nothing. A failure is
// logged with the deck id and never reaches the caller. TimeProvider drives the second, so tests step it with a fake clock.
// It never reads the caller (ICurrentActor, IHttpContextAccessor): it runs after the hub call or request that marked it.
[RegisterSingleton(For = typeof(IReadingIn))]
public sealed class ReadingInPump(IServiceScopeFactory scopes, IAudienceEvents events, TimeProvider time, ILogger<ReadingInPump> logger) : IReadingIn, IDisposable
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(1);

    private readonly Lock _gate = new();
    private readonly Dictionary<string, DeckWindow> _windows = new(StringComparer.Ordinal);

    // The publish last started for each deck, which the next one waits for, by its turn; dropped once it is the last and has
    // finished.
    private readonly Dictionary<string, (long Turn, Task Publishing)> _publishing = new(StringComparer.Ordinal);
    private long _turns;

    // The decks whose last event carried counts, so turning translations off sends one counts: null and no more.
    private readonly HashSet<string> _showing = new(StringComparer.Ordinal);

    private bool _stopped;

    public void Changed(string deckId)
    {
        try
        {
            lock (_gate)
            {
                if (_stopped)
                {
                    return;
                }
                if (_windows.TryGetValue(deckId, out var window))
                {
                    window.Dirty = true;
                    return;
                }
                window = new DeckWindow();
                _windows[deckId] = window;
                StartLocked(deckId, window);
            }
        }
        catch (Exception e)
        {
            // Changed is called from hub calls and the feed, which must not fail because the counter could not be scheduled.
            logger.LogError(e, "Could not schedule the Reading in counts of deck {DeckId}", deckId);
        }
    }

    public async Task<IReadOnlyList<ReadingInCount>?> CurrentAsync(string deckId)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await CurrentAsync(scope.ServiceProvider, deckId);
    }

    public void Dispose()
    {
        lock (_gate)
        {
            _stopped = true;
            foreach (var window in _windows.Values)
            {
                window.Timer?.Dispose();
            }
            _windows.Clear();
        }
    }

    // Null while translations are off. Otherwise the primary first, even at 0, then each language of the deck's list in its
    // order, left out at 0. A connection still placed in a language the settings no longer offer is regrouped by the next
    // publish of the feed, which marks the deck again; until then it is not counted.
    private static async Task<IReadOnlyList<ReadingInCount>?> CurrentAsync(IServiceProvider services, string deckId)
    {
        var settings = await services.GetRequiredService<IDeckTranslations>().ForDeckAsync(deckId);
        if (!settings.Enabled)
        {
            return null;
        }
        var counts = (await services.GetRequiredService<IAudienceRoster>().ReadingAsync(deckId))
            .ToDictionary(count => count.Code, count => count.Count, StringComparer.Ordinal);
        var reading = new List<ReadingInCount> { new(settings.Primary, counts.GetValueOrDefault(settings.Primary)) };
        foreach (var language in settings.Languages.Where(language => language != settings.Primary))
        {
            if (counts.GetValueOrDefault(language) is var count and > 0)
            {
                reading.Add(new ReadingInCount(language, count));
            }
        }
        return reading;
    }

    // The window's second has passed: publish what was marked in it and run another second, or close it.
    private void OnTick(string deckId)
    {
        lock (_gate)
        {
            if (_stopped || !_windows.TryGetValue(deckId, out var window))
            {
                return;
            }
            window.Timer?.Dispose();
            window.Timer = null;
            if (!window.Dirty)
            {
                _windows.Remove(deckId);
                return;
            }
            StartLocked(deckId, window);
        }
    }

    // Starts a publish after the deck's last one, and the timer that ends the window's second.
    private void StartLocked(string deckId, DeckWindow window)
    {
        window.Dirty = false;
        window.Timer = time.CreateTimer(state => OnTick((string)state!), deckId, Interval, Timeout.InfiniteTimeSpan);
        var previous = _publishing.GetValueOrDefault(deckId).Publishing ?? Task.CompletedTask;
        var turn = ++_turns;
        // Forget takes the lock this caller holds, so the entry is in place before the publish can drop it.
        _publishing[deckId] = (turn, Task.Run(() => PublishAfterAsync(previous, deckId, turn)));
    }

    // previous never throws: every publish catches its own failure.
    private async Task PublishAfterAsync(Task previous, string deckId, long turn)
    {
        await previous;
        try
        {
            await PublishAsync(deckId);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Publishing the Reading in counts of deck {DeckId} failed", deckId);
        }
        finally
        {
            Forget(deckId, turn);
        }
    }

    private void Forget(string deckId, long turn)
    {
        lock (_gate)
        {
            if (_publishing.TryGetValue(deckId, out var last) && last.Turn == turn)
            {
                _publishing.Remove(deckId);
            }
        }
    }

    private async Task PublishAsync(string deckId)
    {
        await using var scope = scopes.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var found = await services.GetRequiredService<IAudienceSessions>().ForDeckAsync(deckId);
        if (found?.Phase != AudiencePhase.Live)
        {
            // The presenter's counter goes with the session; the next one starts from the live view.
            Show(deckId, false);
            return;
        }
        var counts = await CurrentAsync(services, deckId);
        var wasShowing = Show(deckId, counts != null);
        if (counts == null && !wasShowing)
        {
            return;
        }
        await events.PublishAsync(new ReadingIn(deckId, counts));
    }

    // Records whether the deck's last event carried counts, and returns whether it did before.
    private bool Show(string deckId, bool showing)
    {
        lock (_gate)
        {
            return showing ? !_showing.Add(deckId) : _showing.Remove(deckId);
        }
    }

    // A deck's one-second window: whether a change was marked since its last publish, and the timer that ends it.
    private sealed class DeckWindow
    {
        public bool Dirty { get; set; }

        public ITimer? Timer { get; set; }
    }
}
