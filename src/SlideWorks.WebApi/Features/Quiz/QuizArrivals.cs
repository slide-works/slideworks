using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Quiz;

// Runs the quiz's arrival rule (IQuizRounds.ArriveAsync, C7) for where the presenter is. States reach observers out of
// order, from several devices and pods, so a signal says only which deck: under the lock quiz-arrival:<deck id>, one
// arrival at a time across pods, each try reads the position the registry holds now and arrives there. So the last signal
// after the last move always reads that move. A position that is no longer current when the rule has the deck's lock does
// nothing (isCurrent), so a try whose lease lapsed can't apply an old step over a newer one: the newer move's own signal
// arrives there.
//
// Accepted: only the position of the moment is saved. When one device moves inside a quiz and another leaves it before the
// first move's arrival has read the position, that step is never saved, and coming back lands on the one before. The final
// position still wins.
//
// Lock order: quiz-arrival:<deck id>, then poll:<deck id> (IQuizRounds), then the feed's and the publisher's (its refresh and
// publish). It never takes poll-arrival:<deck id>. Nothing holding any of the later locks may take this one: only the
// registry's observer loop and Go live call it, holding none.
//
// A move and Go live never fail for the quiz and never wait long for it: the caller waits Wait at most, and the arrival
// then finishes by itself. A try that fails is made again after each of Retries, one deck at a time, since no other signal
// may come: before the commit the run is behind the screen and the presenter's buttons are refused, and after it a repeat
// finds nothing changed. So a later try also refreshes the audience and publishes the slide on screen and the one left,
// changed or not. A pod that dies needs no retry: its windows join again, and a join is a signal. The retries are kept in
// memory, in this one instance.
//
// A deck that has no quiz takes no lock here. A run needs a slide with quiz settings, which are cleared only when the
// slide's layout changes away, and that edit is refused while a round is unclosed.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class QuizArrivals(
    IServiceScopeFactory scopes,
    ILiveLocks locks,
    TimeProvider clock,
    ILogger<QuizArrivals> logger) : IHostedService, IDisposable
{
    // How long a move or Go live waits for an arrival.
    public static readonly TimeSpan Wait = RoundAnnouncements.Wait;

    public static readonly IReadOnlyList<TimeSpan> Retries =
        [TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(2), TimeSpan.FromSeconds(4), TimeSpan.FromSeconds(8)];

    private readonly Lock _gate = new();

    // The decks whose arrival failed and is being tried again.
    private readonly Dictionary<string, Retry> _retries = new(StringComparer.Ordinal);
    private readonly HashSet<Task> _running = [];
    private readonly CancellationTokenSource _stopping = new();
    private int _disposed;

    // Never throws.
    public async Task ArriveAsync(string deckId)
    {
        using var waiting = new CancellationTokenSource();
        // Armed before the arrival starts, so a clock that moves once it has started also ends the wait.
        var limit = Task.Delay(Wait, clock, waiting.Token);
        var arrival = Track(Task.Run(() => FirstTryAsync(deckId), CancellationToken.None));
        await Task.WhenAny(arrival, limit);
        await waiting.CancelAsync();
    }

    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    // Gives up the retries that are waiting, and waits for the tries in hand, no longer than the host allows.
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        if (Volatile.Read(ref _disposed) == 0)
        {
            try
            {
                await _stopping.CancelAsync();
            }
            catch (ObjectDisposedException)
            {
                // Disposed between the check and the cancel: Dispose already cancelled it.
            }
        }
        Task[] running;
        lock (_gate)
        {
            running = [.. _running];
        }
        await Task.WhenAny(Task.WhenAll(running), Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken));
    }

    // Cancels before releasing the source, so a Dispose that runs before StopAsync still ends the retries. Safe to call twice.
    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 0)
        {
            _stopping.Cancel();
            _stopping.Dispose();
        }
    }

    private Task Track(Task task)
    {
        lock (_gate)
        {
            _running.RemoveWhere(done => done.IsCompleted);
            _running.Add(task);
        }
        return task;
    }

    private async Task FirstTryAsync(string deckId)
    {
        var left = new HashSet<int>();
        if (!await TryAsync(deckId, left, publishAnyway: false))
        {
            TryAgain(deckId, left);
        }
    }

    // Starts the retries of a deck, or gives those already running their full number again.
    private void TryAgain(string deckId, IReadOnlyCollection<int> left)
    {
        lock (_gate)
        {
            if (_retries.TryGetValue(deckId, out var already))
            {
                already.Failed(left);
                return;
            }
            var retry = new Retry(left);
            _retries.Add(deckId, retry);
            // Armed here, so the pause counts from the failure.
            var pause = Pause(Retries[0]);
            _ = Track(RetryAsync(deckId, retry, pause));
        }
    }

    // Ends at once when this has stopped, also after Dispose, when the source no longer gives its token.
    private Task Pause(TimeSpan time)
    {
        try
        {
            return Task.Delay(time, clock, _stopping.Token);
        }
        catch (ObjectDisposedException)
        {
            return Task.CompletedTask;
        }
    }

    private async Task RetryAsync(string deckId, Retry retry, Task pause)
    {
        while (!_stopping.IsCancellationRequested)
        {
            await pause.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
            if (_stopping.IsCancellationRequested)
            {
                return;
            }
            HashSet<int> left;
            int failures;
            lock (_gate)
            {
                (left, failures) = ([.. retry.Left()], retry.Failures);
                retry.Tries++;
                // The next pause starts before this try, so the tries are no further apart than a slow one is long.
                pause = Pause(Retries[Math.Min(retry.Tries, Retries.Count - 1)]);
            }
            var done = await TryAsync(deckId, left, publishAnyway: true);
            lock (_gate)
            {
                retry.Publish(left);
                if (done && retry.Failures == failures)
                {
                    _retries.Remove(deckId);
                    return;
                }
                if (!done && retry.Tries >= Retries.Count)
                {
                    _retries.Remove(deckId);
                    logger.LogError("Gave up on the quiz arrival of deck {DeckId} after {Tries} retries", deckId, retry.Tries);
                    return;
                }
            }
        }
    }

    // One try. left takes the number of the slide whose round is unclosed, before the rule runs, so that a later try can
    // publish it. False when it failed.
    private async Task<bool> TryAsync(string deckId, HashSet<int> left, bool publishAnyway)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var services = scope.ServiceProvider;
            // Resolved before the first await, so that the change log names whoever moved.
            var rounds = services.GetRequiredService<IQuizRounds>();
            var db = services.GetRequiredService<AppDbContext>();
            if (!await db.Polls.AnyAsync(p => p.DeckId == deckId && p.Quiz != null, CancellationToken.None))
            {
                return true;
            }
            await using var lease = await locks.AcquireAsync(LiveKeys.QuizArrivalLock(deckId), CancellationToken.None);
            var presentations = services.GetRequiredService<IPresentations>();
            if (await presentations.GetAsync(deckId) is not { } at)
            {
                return true;
            }
            var unclosed = await db.PollRounds.AsNoTracking()
                .Where(r => r.Kind == PollKind.Quiz && r.ClosedAt == null
                    && db.AudienceSessions.Any(s => s.Id == r.SessionId && s.DeckId == deckId && s.EndedAt == null))
                .Join(db.Slides.Where(s => s.DeletedAt == null), r => r.SlideId, s => (Guid?)s.Id, (_, s) => s.Position)
                .ToListAsync(CancellationToken.None);
            left.UnionWith(unclosed.Select(position => position + 1));
            await rounds.ArriveAsync(deckId, at.Slide, at.Step,
                async () => await presentations.GetAsync(deckId) is { } now && (now.Slide, now.Step) == (at.Slide, at.Step));
            if (publishAnyway)
            {
                await services.GetRequiredService<IAudienceRelay>().RefreshAsync(deckId);
                var publisher = services.GetRequiredService<IPollPublisher>();
                foreach (var slide in left.Append(at.Slide).Distinct())
                {
                    await publisher.PublishAsync(deckId, slide);
                }
            }
            return true;
        }
        catch (Exception e)
        {
            logger.LogError(e, "The quiz arrival rule failed for deck {DeckId}", deckId);
            return false;
        }
    }

    public sealed class HostedSeam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<QuizArrivals>();
    }

    private sealed class Retry(IReadOnlyCollection<int> left)
    {
        // The slides left behind, which a try publishes besides the one on screen.
        private readonly HashSet<int> _left = [.. left];

        public int Tries { get; set; }

        // How many arrivals failed since these retries started, so that a try which ran before the newest failure isn't the last.
        public int Failures { get; private set; }

        public IReadOnlyList<int> Left() => [.. _left];

        public void Publish(IReadOnlyCollection<int> left) => _left.UnionWith(left);

        public void Failed(IReadOnlyCollection<int> left)
        {
            Publish(left);
            Failures++;
            Tries = 0;
        }
    }
}
