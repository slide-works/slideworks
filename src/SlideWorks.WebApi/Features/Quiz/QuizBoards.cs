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
// waits for that. The presenter, the big screen and every phone get their places from here, so they agree.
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
    private readonly Dictionary<Guid, Board> _kept = [];
    private long _uses;

    public async Task<IReadOnlyList<QuizStanding>> OfAsync(Guid runId)
    {
        if (await VersionAsync(runId) is not { } now)
        {
            return [];
        }
        var board = BoardFor(runId, now);
        var keep = false;
        try
        {
            var standings = await board.Standings.Value;
            keep = true;
            return standings;
        }
        finally
        {
            // A load that failed is not one to hand to the next read.
            if (!keep)
            {
                Drop(runId, board);
            }
        }
    }

    // The kept standings when they are at least as new as what was just read, else a load that everyone who comes next
    // shares.
    private Board BoardFor(Guid runId, RunVersion now)
    {
        // So that reads arriving together start one load between them.
        lock (_gate)
        {
            _kept.TryGetValue(runId, out var board);
            if (board is null || board.Version.Revision < now.Revision || board.Version.Players < now.Players)
            {
                var version = board is null ? now : now with
                {
                    Revision = Math.Max(now.Revision, board.Version.Revision),
                    Players = Math.Max(now.Players, board.Version.Players),
                };
                board = new Board(version, new Lazy<Task<IReadOnlyList<QuizStanding>>>(() => LoadAsync(runId, version)));
                _kept[runId] = board;
                Trim(runId, version);
            }
            board.UsedAt = ++_uses;
            return board;
        }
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

    private void Drop(Guid runId, Board failed)
    {
        lock (_gate)
        {
            if (_kept.TryGetValue(runId, out var board) && board == failed)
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

    private sealed record RunVersion(Guid SlideId, Guid SessionId, int Number, QuizScoringMode Scoring, int Revision, int Players);

    private sealed class Board(RunVersion version, Lazy<Task<IReadOnlyList<QuizStanding>>> standings)
    {
        public RunVersion Version { get; } = version;

        public Lazy<Task<IReadOnlyList<QuizStanding>>> Standings { get; } = standings;

        public long UsedAt { get; set; }
    }
}
