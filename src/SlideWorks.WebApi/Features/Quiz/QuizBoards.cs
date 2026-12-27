using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;

namespace SlideWorks.WebApi.Features.Quiz;

// The standings of each run that is being read (IQuizBoards, C9). Every phone asks for them at once after an answer is
// shown, so each instance works them out once for a run's Revision and number of players, and everyone who asks meanwhile
// waits for that. A newer state is loaded after the load that is running, never beside it. The presenter, the big screen and every phone get their places from here, so they agree.
//
// Each call reads the run's Revision and number of players (one query), so a change made on any instance is seen. Every
// change that can move a point or a place raises the Revision in its transaction, and players are never deleted. Only the
// latest standings of a run are kept, a new run drops the ones before it, and no more than KEPT_RUNS runs are kept. A
// singleton: a load opens a scope of its own, because the reads that wait for it share it.
[RegisterSingleton(For = typeof(IQuizBoards))]
public sealed class QuizBoards(IServiceScopeFactory scopes) : IQuizBoards
{
    public const int KEPT_RUNS = 100;

    private readonly Lock _gate = new();
    private readonly Dictionary<Guid, Load> _kept = [];
    private long _uses;

    public async Task<IReadOnlyList<QuizStanding>> OfAsync(Guid runId)
    {
        if (await VersionAsync(runId) is not { } now)
        {
            return [];
        }
        var load = LoadFor(runId, now);
        var keep = false;
        try
        {
            var standings = await load.Standings;
            keep = true;
            return standings;
        }
        finally
        {
            // A load that failed is not one to hand to the next read.
            if (!keep)
            {
                Drop(runId, load);
            }
        }
    }

    // The newest load of the run when it is at least as new as what was just read, or hasn't begun to read; else one that
    // begins after it. So a run has at most one load running and one waiting, however fast it changes, and everyone who asks
    // while one waits shares it.
    private Load LoadFor(Guid runId, RunVersion now)
    {
        // So that reads arriving together start one load between them.
        lock (_gate)
        {
            _kept.TryGetValue(runId, out var load);
            if (load is null || (load.Started && !load.Version.Covers(now)))
            {
                var before = load?.Standings ?? Task.CompletedTask;
                var next = new Load(now);
                // On the pool, because SQLite reads on the caller's thread and everyone who waits would hold one.
                next.Standings = Task.Run(() => LoadAfterAsync(runId, next, before));
                load = _kept[runId] = next;
                Trim(runId, now);
            }
            else if (!load.Started)
            {
                load.Version = load.Version.With(now);
            }
            load.UsedAt = ++_uses;
            return load;
        }
    }

    private async Task<IReadOnlyList<QuizStanding>> LoadAfterAsync(Guid runId, Load load, Task before)
    {
        // Its failure is for those who waited for it, not for this one.
        await before.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        RunVersion version;
        lock (_gate)
        {
            load.Started = true;
            version = load.Version;
        }
        return await LoadAsync(runId, version);
    }

    // Drops the earlier runs of this quiz in this session, then the runs read longest ago.
    private void Trim(Guid runId, RunVersion added)
    {
        foreach (var (id, _) in _kept.Where(k => k.Key != runId && k.Value.Version.SlideId == added.SlideId
            && k.Value.Version.SessionId == added.SessionId && k.Value.Version.Number < added.Number).ToList())
        {
            _kept.Remove(id);
        }
        while (_kept.Count > KEPT_RUNS)
        {
            _kept.Remove(_kept.Where(k => k.Key != runId).MinBy(k => k.Value.UsedAt).Key);
        }
    }

    private void Drop(Guid runId, Load failed)
    {
        lock (_gate)
        {
            if (_kept.TryGetValue(runId, out var load) && load == failed)
            {
                _kept.Remove(runId);
            }
        }
    }

    private async Task<RunVersion?> VersionAsync(Guid runId)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.QuizRuns.AsNoTracking()
            .Where(r => r.Id == runId)
            .Select(r => new RunVersion(r.SlideId, r.SessionId, r.Number, r.Scoring, r.Revision, db.QuizPlayers.Count(p => p.SessionId == r.SessionId)))
            .SingleOrDefaultAsync();
    }

    private async Task<IReadOnlyList<QuizStanding>> LoadAsync(Guid runId, RunVersion run)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var rounds = await db.PollRounds.AsNoTracking()
            .Where(r => r.QuizRunId == runId && r.Kind == PollKind.Quiz && r.OpenedAt != null)
            .ToListAsync();
        var closed = rounds.Where(r => r.ClosedAt != null).Select(r => r.Id).ToList();
        var answers = await db.PollAnswers.AsNoTracking()
            .Where(a => closed.Contains(a.RoundId))
            .Select(a => new PollAnswer { RoundId = a.RoundId, GuestId = a.GuestId, Picks = a.Picks, ElapsedMs = a.ElapsedMs })
            .ToListAsync();
        // After the answers, so that everyone who gave one is among them.
        var players = await db.QuizPlayers.AsNoTracking()
            .Where(p => p.SessionId == run.SessionId)
            .Select(p => new QuizPlayer { Id = p.Id, GuestId = p.GuestId, Name = p.Name, NameKey = p.NameKey, CreatedAt = p.CreatedAt })
            .ToListAsync();
        return QuizStandings.Of(QuizCounting.Rounds(rounds, answers, players), QuizCounting.Entrants(players), run.Scoring);
    }

    private sealed record RunVersion(Guid SlideId, Guid SessionId, int Number, QuizScoringMode Scoring, int Revision, int Players)
    {
        public bool Covers(RunVersion other) => Revision >= other.Revision && Players >= other.Players;

        public RunVersion With(RunVersion other) => this with { Revision = Math.Max(Revision, other.Revision), Players = Math.Max(Players, other.Players) };
    }

    // Version is what was asked for, and grows until the load starts to read.
    private sealed class Load(RunVersion version)
    {
        public RunVersion Version { get; set; } = version;

        public bool Started { get; set; }

        public Task<IReadOnlyList<QuizStanding>> Standings { get; set; } = Task.FromResult<IReadOnlyList<QuizStanding>>([]);

        public long UsedAt { get; set; }
    }
}
