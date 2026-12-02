using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Translations;

namespace SlideWorks.WebApi.Realtime;

// The one publisher of ReadingIn (SW-886 K11): the first change on a deck goes at once, then at most one event per deck per
// second, always with the latest counts (PollTallyPump's pattern). Changed only marks the deck and decides its timing under
// the pump's lock, with no await, so a hub call never waits on a read or a publish. A deck's window opens with a publish, and
// the second after it is timed from when that publish starts running, however late the thread pool runs it. A deck has at
// most one publish running: a change or a tick while it runs only marks the
// deck. The next publish starts when both the second has passed and the running publish has ended, whichever is later, and
// only if a change was marked; otherwise the window closes and the next change goes at once again. So publishes never
// overlap, never start less than a second apart, and a slow publish leaves one pending mark behind it, never a queue.
//
// Each publish reads the counts when it runs, so it carries the latest. A publish opens its own scope, because the deck's
// sessions and settings are read per request. It publishes nothing for a deck that is not live. The pump keeps, per deck,
// whether the presenter is showing counts: set once a counts event is published or CurrentAsync answers counts (the live
// view), cleared once a counts: null event is published or a publish finds the deck not live (End marks it). With translations off it publishes counts: null only while
// that is set, so a deck that never showed counts hears nothing; a failed publish changes nothing. A failure is logged with
// the deck id and never reaches the caller. TimeProvider drives the second, so tests step it with a fake clock.
// It never reads the caller (ICurrentActor, IHttpContextAccessor): it runs after the hub call or request that marked it.
[RegisterSingleton(For = typeof(IReadingIn))]
public sealed class ReadingInPump(IServiceScopeFactory scopes, IAudienceEvents events, TimeProvider time, ILogger<ReadingInPump> logger) : IReadingIn, IDisposable
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(1);

    private readonly Lock _gate = new();
    private readonly Dictionary<string, DeckWindow> _windows = new(StringComparer.Ordinal);

    // The decks whose presenter may be showing counts, so turning translations off sends one counts: null and no more.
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
        var counts = await CurrentAsync(scope.ServiceProvider, deckId);
        if (counts != null)
        {
            // The live view shows these, so turning translations off must reach this presenter even before any event did.
            Show(deckId, true);
        }
        return counts;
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

    // The window's second has passed. While the deck's publish still runs, its end decides; otherwise publish what was marked
    // and run another second, or close the window.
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
            if (!window.Publishing)
            {
                NextLocked(deckId, window);
            }
        }
    }

    // The deck's publish has ended. Before its second has passed the tick decides; after it, this does.
    private void Published(string deckId, DeckWindow window)
    {
        lock (_gate)
        {
            window.Publishing = false;
            if (!_stopped && window.Timer == null && _windows.TryGetValue(deckId, out var current) && ReferenceEquals(current, window))
            {
                NextLocked(deckId, window);
            }
        }
    }

    // Both the second and the publish are over: publish what was marked meanwhile, or close the window.
    private void NextLocked(string deckId, DeckWindow window)
    {
        if (window.Dirty)
        {
            StartLocked(deckId, window);
        }
        else
        {
            _windows.Remove(deckId);
        }
    }

    // Starts the deck's one publish. Its second is timed from when the publish runs, not from here.
    private void StartLocked(string deckId, DeckWindow window)
    {
        window.Dirty = false;
        window.Publishing = true;
        _ = Task.Run(() => PublishThenNextAsync(deckId, window));
    }

    private async Task PublishThenNextAsync(string deckId, DeckWindow window)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            // The publish starts here, however late the thread pool ran it, so the next one cannot start within its second.
            OpenSecond(deckId, window);
            await PublishAsync(scope.ServiceProvider, deckId);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Publishing the Reading in counts of deck {DeckId} failed", deckId);
        }
        finally
        {
            Published(deckId, window);
        }
    }

    // The timer that ends the second after the publish started (none once the pump is stopped).
    private void OpenSecond(string deckId, DeckWindow window)
    {
        lock (_gate)
        {
            if (!_stopped)
            {
                window.Timer = time.CreateTimer(state => OnTick((string)state!), deckId, Interval, Timeout.InfiniteTimeSpan);
            }
        }
    }

    // The showing mark changes only after its event is published, so a failed publish leaves it as it was. A deck that is
    // not live drops it: End marks the deck, and the presenter's view has no counts until the next session shows some.
    private async Task PublishAsync(IServiceProvider services, string deckId)
    {
        var found = await services.GetRequiredService<IAudienceSessions>().ForDeckAsync(deckId);
        if (found?.Phase != AudiencePhase.Live)
        {
            Show(deckId, false);
            return;
        }
        var counts = await CurrentAsync(services, deckId);
        if (counts == null && !IsShowing(deckId))
        {
            return;
        }
        await events.PublishAsync(new ReadingIn(deckId, counts));
        Show(deckId, counts != null);
    }

    private bool IsShowing(string deckId)
    {
        lock (_gate)
        {
            return _showing.Contains(deckId);
        }
    }

    private void Show(string deckId, bool showing)
    {
        lock (_gate)
        {
            if (showing)
            {
                _showing.Add(deckId);
            }
            else
            {
                _showing.Remove(deckId);
            }
        }
    }

    // A deck's window: whether a change was marked since its last publish started, whether that publish still runs, and the
    // timer that ends the second after its start (null until the publish runs, and once that second has passed).
    private sealed class DeckWindow
    {
        public bool Dirty { get; set; }

        public bool Publishing { get; set; }

        public ITimer? Timer { get; set; }
    }
}
