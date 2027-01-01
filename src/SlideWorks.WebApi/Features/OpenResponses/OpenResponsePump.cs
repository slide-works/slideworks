using Agoda.IoC.Core;
using SlideWorks.Core.OpenResponses;

namespace SlideWorks.WebApi.Features.OpenResponses;

// Turns guests' words and texts into publishes, as PollTallyPump does for polls (SW-2187): at most one publish per changed
// slide per deck in each half second, and while the pump runs, no change left unpublished. Mark only marks the deck's slide
// dirty, so a guest's send never waits on a publish. The first change after a quiet half second is published at once, on the
// thread pool; changes inside the half second after a publish wait for it to pass and go out together then. A deck's window
// closes after a half second with nothing to publish, and runs one publish at a time.
//
// The publisher reads the state as it is when it runs, so after a close or a dismissal it is current or sends nothing. The
// presenter's actions don't come through here: they publish directly.
//
// A publish that throws, a cancellation included, is logged and its slide stays marked, so it is tried again at the window's
// next turn, unless the pump is stopping. TimeProvider drives the half second. On stop it drops its timers and waits for
// publishes already running. What was waiting for its turn is dropped, as in PollTallyPump: with several instances, screens
// on the others can miss it until the next event. Each instance paces its own guests. One instance is the pump and the hosted service, through
// the seams.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IOpenResponsePump), Factory = typeof(PumpSeam))]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class OpenResponsePump(
    IWordCloudPublisher wordClouds,
    IOpenTextPublisher openTexts,
    TimeProvider time,
    ILogger<OpenResponsePump> logger) : IOpenResponsePump, IHostedService, IDisposable
{
    public static readonly TimeSpan Interval = TimeSpan.FromMilliseconds(500);

    private readonly Lock _gate = new();
    private readonly Dictionary<string, DeckWindow> _windows = new(StringComparer.Ordinal);
    private readonly HashSet<Task> _running = [];
    private bool _stopped;

    private bool IsStopped
    {
        get
        {
            lock (_gate)
            {
                return _stopped;
            }
        }
    }

    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        Task[] running;
        lock (_gate)
        {
            running = [.. _running];
        }
        Dispose();
        // When the host stops waiting, the publishes still running end on their own.
        await Task.WhenAny(Task.WhenAll(running), Task.Delay(Timeout.InfiniteTimeSpan, time, cancellationToken));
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

    public void Mark(string deckId, int slide, OpenResponseKind kind)
    {
        lock (_gate)
        {
            if (_stopped)
            {
                return;
            }
            if (_windows.TryGetValue(deckId, out var window))
            {
                window.Mark(slide, kind);
                return;
            }
            window = new DeckWindow();
            window.Mark(slide, kind);
            _windows[deckId] = window;
        }
        Track(Task.Run(() => RunAsync(deckId)));
    }

    // The window's half second has passed: publish what changed in it, or close the window when nothing did.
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
        }
        Track(RunAsync(deckId));
    }

    private async Task RunAsync(string deckId)
    {
        try
        {
            await PumpAsync(deckId);
        }
        catch (Exception e) when (e is not OperationCanceledException || !IsStopped)
        {
            logger.LogError(e, "The open response pump failed for deck {DeckId}", deckId);
        }
    }

    private async Task PumpAsync(string deckId)
    {
        while (true)
        {
            IReadOnlyList<(int Slide, OpenResponseKind Kind)> changed;
            lock (_gate)
            {
                if (_stopped || !_windows.TryGetValue(deckId, out var window))
                {
                    return;
                }
                changed = window.Take();
                if (changed.Count == 0)
                {
                    _windows.Remove(deckId);
                    return;
                }
                window.PublishedAt = time.GetUtcNow();
            }
            foreach (var (slide, kind) in changed)
            {
                await PublishAsync(deckId, slide, kind);
            }
            lock (_gate)
            {
                if (_stopped || !_windows.TryGetValue(deckId, out var window))
                {
                    return;
                }
                var wait = window.PublishedAt + Interval - time.GetUtcNow();
                if (wait > TimeSpan.Zero)
                {
                    window.Timer = time.CreateTimer(state => OnTick((string)state!), deckId, wait, Timeout.InfiniteTimeSpan);
                    return;
                }
            }
        }
    }

    private async Task PublishAsync(string deckId, int slide, OpenResponseKind kind)
    {
        try
        {
            await (kind == OpenResponseKind.WordCloud
                ? wordClouds.PublishAsync(deckId, slide, CancellationToken.None)
                : openTexts.PublishAsync(deckId, slide, CancellationToken.None));
        }
        catch (Exception e) when (e is not OperationCanceledException || !IsStopped)
        {
            logger.LogError(e, "Publishing the {Kind} on slide {Slide} of deck {DeckId} failed", kind, slide, deckId);
            // Its last change may be its last ever. The window is still open, so this waits for the next turn.
            Mark(deckId, slide, kind);
        }
    }

    // Keeps the pumps that are running, for StopAsync to wait on; finished ones are dropped as new ones start.
    private void Track(Task pumping)
    {
        lock (_gate)
        {
            _running.RemoveWhere(t => t.IsCompleted);
            _running.Add(pumping);
        }
    }

    // Resolves the small interface to the same instance.
    public sealed class PumpSeam : IComponentFactory<IOpenResponsePump>
    {
        public IOpenResponsePump Build(IComponentResolver c) => c.Resolve<OpenResponsePump>();
    }

    // Resolves the hosted service to the same instance.
    public sealed class HostedSeam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<OpenResponsePump>();
    }

    // A deck's half-second window: what changed since its last publish, when that publish started, and the timer that ends
    // the window.
    private sealed class DeckWindow
    {
        private readonly HashSet<(int Slide, OpenResponseKind Kind)> _dirty = [];

        public DateTimeOffset PublishedAt { get; set; }

        public ITimer? Timer { get; set; }

        public void Mark(int slide, OpenResponseKind kind) => _dirty.Add((slide, kind));

        // The dirty slides in order, and none left dirty.
        public IReadOnlyList<(int Slide, OpenResponseKind Kind)> Take()
        {
            (int Slide, OpenResponseKind Kind)[] changed = [.. _dirty.Order()];
            _dirty.Clear();
            return changed;
        }
    }
}
