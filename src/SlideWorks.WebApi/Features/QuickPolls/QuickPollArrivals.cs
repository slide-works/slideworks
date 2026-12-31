using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using PollWrites = SlideWorks.WebApi.Features.Polls.Polls;

namespace SlideWorks.WebApi.Features.QuickPolls;

// What closes and dismisses a quick poll when the presenter leaves its slide or the talk ends (SW-619 C5).
//
// Arrival: states reach observers out of order, from several devices and pods, so a signal says only which deck. Under the
// lock quick-poll:<deck id>, which Start holds too, the try reads the position the registry holds now and compares the
// asked-on slide with the slide there by id, so adding or moving slides is not leaving. A start that holds the lock while
// the presenter moves has committed its poll by the time this looks.
//
// End of the talk: LiveCommands calls EndSessionAsync before and after the session is ended. While the session is live a
// failure is thrown, so the talk stays on and End can be pressed again. Once it has ended, pressing End again does nothing
// and a failure would stop the rest of the end, so it is retried here instead.
//
// Lock order: quick-poll:<deck id> (arrivals only), then poll:<deck id>, then the round's (open-round:<deck id> for a
// word cloud or short text). The refresh and the gone event
// go out after the commit, with none of them held.
//
// An arrival never fails for a quick poll and waits Wait at most. A try that fails is made again after each of Retries. A
// quick poll that try dismissed before it failed is announced by the next. The retries are kept in memory, in this one
// instance.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class QuickPollArrivals(
    IServiceScopeFactory scopes,
    ILiveLocks locks,
    TimeProvider clock,
    ILogger<QuickPollArrivals> logger) : IHostedService, IDisposable
{
    // How long a move waits for an arrival.
    public static readonly TimeSpan Wait = QuizArrivals.Wait;

    public static readonly IReadOnlyList<TimeSpan> Retries = QuizArrivals.Retries;

    // The change log's name for a close that no request is behind, as a retry's: the app's, as Polls gives a deadline's.
    private const string SYSTEM_ACTOR = "SlideWorks";

    private readonly Lock _gate = new();

    // What failed and is being tried again, by deck, and by session for an end of a talk.
    private readonly Dictionary<string, Retry> _retries = new(StringComparer.Ordinal);
    private readonly HashSet<Task> _running = [];
    private readonly CancellationTokenSource _stopping = new();
    private int _disposed;

    // The presenter may have moved: reads where they are. Never throws.
    public async Task ArriveAsync(string deckId)
    {
        using var waiting = new CancellationTokenSource();
        // Armed before the arrival starts, so a clock that moves once it has started also ends the wait.
        var limit = Task.Delay(Wait, clock, waiting.Token);
        var arrival = Track(Task.Run(() => FirstTryAsync(deckId, deckId, owed => LeaveAsync(deckId, owed), []), CancellationToken.None));
        await Task.WhenAny(arrival, limit);
        await waiting.CancelAsync();
    }

    // The talk is ending, or has just ended. Called twice for one end, so a repeat finds nothing to do.
    public async Task EndSessionAsync(string deckId, Guid sessionId)
    {
        var key = $"{deckId}/{sessionId}";
        var owed = new HashSet<Guid>();
        // Counted while the roster is still open: a retry may run after it has closed, and would count nobody.
        int? joined = null;
        Func<HashSet<Guid>, Task> again = ids => EndedAsync(deckId, sessionId, joined, ids);
        var live = false;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            live = await db.AudienceSessions.AnyAsync(s => s.Id == sessionId && s.EndedAt == null, CancellationToken.None);
            joined = await scope.ServiceProvider.GetRequiredService<IAudienceRoster>().CountAsync(sessionId.ToString());
            await DismissAsync(scope.ServiceProvider, deckId, sessionId, stayingOn: null, owed);
        }
        catch (Exception e) when (!live)
        {
            logger.LogError(e, "Closing the quick poll of deck {DeckId} at the end of session {SessionId} failed", deckId, sessionId);
            TryAgain(key, deckId, again, owed);
            return;
        }
        // Committed: a failure to tell the screens and phones is not one to end the talk over.
        await FirstTryAsync(key, deckId, ids => AnnounceAsync(deckId, ids), owed, again);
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

    // One try of the arrival rule. A deck with no quick poll costs one read.
    private async Task LeaveAsync(string deckId, HashSet<Guid> owed)
    {
        await using (var scope = scopes.CreateAsyncScope())
        {
            var services = scope.ServiceProvider;
            // Resolved before the first await, so that the change log names whoever moved.
            services.GetRequiredService<ICurrentActor>();
            var db = services.GetRequiredService<AppDbContext>();
            await using var lease = await locks.AcquireAsync(LiveKeys.QuickPollLock(deckId), CancellationToken.None);
            if (await db.QuickPolls.AnyAsync(q => q.DeckId == deckId && q.DismissedAt == null, CancellationToken.None)
                // Outside the transaction: the registry takes database locks of its own.
                && await services.GetRequiredService<IPresentations>().GetAsync(deckId) is { } at)
            {
                await DismissAsync(services, deckId, ended: null, stayingOn: at.Slide, owed);
            }
        }
        await AnnounceAsync(deckId, owed);
    }

    // A retry for the end of a talk. It closes only once the session has ended: an End that failed leaves the talk on, and
    // a quick poll of it is then the presenter's again.
    private async Task EndedAsync(string deckId, Guid sessionId, int? joined, HashSet<Guid> owed)
    {
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var peak = await db.AudienceSessions
                .Where(s => s.Id == sessionId && s.EndedAt != null)
                .Select(s => (int?)s.PeakJoined)
                .SingleOrDefaultAsync(CancellationToken.None);
            if (peak != null)
            {
                // The session's peak when the count itself failed.
                await DismissAsync(scope.ServiceProvider, deckId, sessionId, stayingOn: null, owed, joined ?? peak);
            }
        }
        await AnnounceAsync(deckId, owed);
    }

    // Closes and dismisses the current quick poll of the ended session, or of the live one, unless the slide at stayingOn
    // (1-based) is the one it was asked on. Its id goes into owed before the commit. joined, when given, is stored as the
    // closed round's JoinedAtClose in place of the roster's count of the moment.
    private async Task DismissAsync(IServiceProvider services, string deckId, Guid? ended, int? stayingOn, HashSet<Guid> owed, int? joined = null)
    {
        var db = services.GetRequiredService<AppDbContext>();
        var rows = services.GetRequiredService<QuickPollRows>();
        var views = services.GetRequiredService<QuickPollViews>();
        var reader = services.GetRequiredService<PollReader>();
        var activity = services.GetRequiredService<IActivityLog>();
        var actor = services.GetRequiredService<ICurrentActor>();
        await using var transaction = await db.Database.BeginTransactionAsync(CancellationToken.None);
        await db.LockAsync(PollWrites.DeckLock(deckId), CancellationToken.None);
        if ((ended ?? await reader.LiveSessionAsync(deckId)) is not { } session || await rows.CurrentAsync(session) is not { } quick)
        {
            return;
        }
        if (stayingOn is { } slide
            && await db.Slides.AnyAsync(s => s.Id == quick.AskedOnSlideId && s.DeletedAt == null && s.Position == slide - 1, CancellationToken.None))
        {
            return;
        }
        owed.Add(quick.Id);
        var closed = await rows.CloseOpenRoundAsync(quick);
        // A word cloud or short text's round stores no count of who was there.
        if (closed && joined != null && !QuickOpenPolls.Asks(quick.Preset))
        {
            (await rows.RoundsAsync(quick.Id))[^1].JoinedAtClose = joined;
        }
        quick.Small = false;
        quick.DismissedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(CancellationToken.None);
        if (closed)
        {
            var summary = QuickPollViews.ClosedSummary(await views.SlideNumberAsync(quick), await rows.AnsweredAsync(quick));
            var entry = actor.IsSignedIn
                ? ActivityEntry.By(actor, tool: null, summary)
                : new ActivityEntry(SYSTEM_ACTOR, ActorKind.Person, ActorVia.Web, Tool: null, summary, ActorUserId: null);
            await activity.RecordAsync(deckId, entry);
        }
        await transaction.CommitAsync(CancellationToken.None);
    }

    // Refreshes the phones and says each of these that is dismissed is gone. Safe to repeat: a client drops it by id.
    private async Task AnnounceAsync(string deckId, HashSet<Guid> owed)
    {
        if (owed.Count == 0)
        {
            return;
        }
        await using var scope = scopes.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var views = services.GetRequiredService<QuickPollViews>();
        var ids = owed.ToList();
        var gone = await services.GetRequiredService<AppDbContext>().QuickPolls.AsNoTracking()
            .Where(q => ids.Contains(q.Id) && q.DismissedAt != null)
            .ToListAsync(CancellationToken.None);
        if (gone.Count == 0)
        {
            return;
        }
        try
        {
            await services.GetRequiredService<IAudienceRelay>().RefreshAsync(deckId);
        }
        finally
        {
            foreach (var quick in gone)
            {
                await views.PublishGoneAsync(deckId, quick);
            }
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

    // Runs attempt once; when it fails, again (attempt itself unless another is given) is retried.
    private async Task FirstTryAsync(
        string key,
        string deckId,
        Func<HashSet<Guid>, Task> attempt,
        HashSet<Guid> owed,
        Func<HashSet<Guid>, Task>? again = null)
    {
        if (!await TryAsync(deckId, attempt, owed))
        {
            TryAgain(key, deckId, again ?? attempt, owed);
        }
    }

    private async Task<bool> TryAsync(string deckId, Func<HashSet<Guid>, Task> attempt, HashSet<Guid> owed)
    {
        try
        {
            await attempt(owed);
            return true;
        }
        catch (Exception e)
        {
            logger.LogError(e, "Closing the quick poll of deck {DeckId} failed", deckId);
            return false;
        }
    }

    // Starts the retries of a key, or gives those already running their full number again.
    private void TryAgain(string key, string deckId, Func<HashSet<Guid>, Task> attempt, IReadOnlyCollection<Guid> owed)
    {
        lock (_gate)
        {
            if (_retries.TryGetValue(key, out var already))
            {
                already.Failed(attempt, owed);
                return;
            }
            var retry = new Retry(attempt, owed);
            _retries.Add(key, retry);
            // Armed here, so the pause counts from the failure.
            var pause = Pause(Retries[0]);
            _ = Track(RetryAsync(key, deckId, retry, pause));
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

    private async Task RetryAsync(string key, string deckId, Retry retry, Task pause)
    {
        while (!_stopping.IsCancellationRequested)
        {
            await pause.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
            if (_stopping.IsCancellationRequested)
            {
                return;
            }
            Func<HashSet<Guid>, Task> attempt;
            HashSet<Guid> owed;
            int failures;
            lock (_gate)
            {
                (attempt, owed, failures) = (retry.Attempt, [.. retry.Owed()], retry.Failures);
                retry.Tries++;
                // The next pause starts before this try, so the tries are no further apart than a slow one is long.
                pause = Pause(Retries[Math.Min(retry.Tries, Retries.Count - 1)]);
            }
            var done = await TryAsync(deckId, attempt, owed);
            lock (_gate)
            {
                retry.Owe(owed);
                if (done && retry.Failures == failures)
                {
                    _retries.Remove(key);
                    return;
                }
                if (!done && retry.Tries >= Retries.Count)
                {
                    _retries.Remove(key);
                    logger.LogError("Gave up on closing the quick poll of deck {DeckId} after {Tries} retries", deckId, retry.Tries);
                    return;
                }
            }
        }
    }

    public sealed class HostedSeam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<QuickPollArrivals>();
    }

    private sealed class Retry(Func<HashSet<Guid>, Task> attempt, IReadOnlyCollection<Guid> owed)
    {
        // The newest failure's, which knows the most.
        public Func<HashSet<Guid>, Task> Attempt { get; private set; } = attempt;

        // The quick polls whose dismissal may not have been said yet.
        private readonly HashSet<Guid> _owed = [.. owed];

        public int Tries { get; set; }

        // How many tries failed since these retries started, so that one which ran before the newest failure isn't the last.
        public int Failures { get; private set; }

        public IReadOnlyList<Guid> Owed() => [.. _owed];

        public void Owe(IReadOnlyCollection<Guid> ids) => _owed.UnionWith(ids);

        public void Failed(Func<HashSet<Guid>, Task> newer, IReadOnlyCollection<Guid> ids)
        {
            Attempt = newer;
            Owe(ids);
            Failures++;
            Tries = 0;
        }
    }
}
