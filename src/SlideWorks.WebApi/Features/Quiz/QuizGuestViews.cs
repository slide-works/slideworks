using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Quiz;

// One guest's own part of a quiz (IQuizGuestViews, C10). What they may not know yet is left out here, never sent to be
// hidden, and nothing of anyone else's is read into the view. Every read is small and untracked, and the standings are
// IQuizBoards', which works them out once for everyone. Nothing it reads is logged.
[RegisterPerRequest(For = typeof(IQuizGuestViews))]
public class QuizGuestViews(AppDbContext db, IQuizBoards boards, IQuizPlayers players) : IQuizGuestViews
{
    private const int ALL_PLACES = 3;

    public async Task<GuestPollView?> GuestAsync(string deckId, Guid sessionId, string guestId, PollActivity activity)
    {
        if (activity.Quiz is not { } quiz)
        {
            return null;
        }
        var player = await db.QuizPlayers.AsNoTracking().SingleOrDefaultAsync(p => p.SessionId == sessionId && p.GuestId == guestId);
        if (player is null && quiz.Stage != QuizStage.Start)
        {
            player = await players.EnsureAsync(sessionId, guestId, quiz.Stage == QuizStage.Question ? quiz.Question : null);
        }

        var (standings, gainedHere) = await KnownAsync(Guid.Parse(quiz.Run), quiz, activity);
        var of = standings?.Count ?? await db.QuizPlayers.CountAsync(p => p.SessionId == sessionId);
        var own = player is null ? null : standings?.FirstOrDefault(s => s.Player == player.Id);

        var mine = await MineAsync(activity.Round, guestId);
        var guest = new QuizGuest(
            player?.Name,
            player?.Assigned ?? false,
            player?.Renamed ?? false,
            player?.FromQuestion,
            own?.Points,
            own?.Place,
            of,
            own?.Moved,
            own?.Right,
            own?.TimeMs,
            gainedHere ? own?.Gained : null,
            mine is { ElapsedMs: { } elapsed } ? new QuizGuestAnswer(mine.Picks[0], elapsed) : null);
        return new GuestPollView(activity, mine, null, false, Quiz: guest);
    }

    // The standings when points and places may be told now (C10), else null: on a leaderboard, after the last place of the
    // winners, and elsewhere once the answer to the last question that counts is shown. GainedHere is false on a question
    // whose round isn't the one Gained is measured by, so that a phone never shows one question another's points.
    //
    // The rounds are read again after the standings, because the presenter may have moved on while they were read, and what
    // closed in the meantime is in them. On a question, any round opened since the first read is a reason to leave them out.
    // A leaderboard and the winners have no first read: the activity's Number is the next round's, so a round opened with
    // that number or a higher one was opened after the screen was read.
    private async Task<(IReadOnlyList<QuizStanding>? Standings, bool GainedHere)> KnownAsync(Guid runId, QuizActivity quiz, PollActivity activity)
    {
        if (quiz.Stage == QuizStage.Winners && quiz.Revealed < ALL_PLACES)
        {
            return default;
        }
        var before = quiz.Stage is QuizStage.Board or QuizStage.Winners ? null : await CountedAsync(runId);
        if (before is { LastShown: false })
        {
            return default;
        }
        var standings = await boards.OfAsync(runId);
        var after = await CountedAsync(runId);
        var may = before is null
            ? after.LastShown || after.HighestOpened < activity.Number
            : after.LastShown && after.HighestOpened == before.HighestOpened;
        return may
            ? (standings, quiz.Stage != QuizStage.Question || after.LastRound?.ToString() == activity.Round)
            : default;
    }

    // The last round that counts, by QuizCounting's rule (each question's last opened one, when closed), and the highest
    // number of an opened round of the run.
    private async Task<Counted> CountedAsync(Guid runId)
    {
        var opened = await db.PollRounds.AsNoTracking()
            .Where(r => r.QuizRunId == runId && r.Kind == PollKind.Quiz && r.OpenedAt != null)
            .Select(r => new { r.Id, r.Question, r.Number, r.OpenedAt, r.ClosedAt, r.AnswerShownAt })
            .ToListAsync();
        var last = opened.GroupBy(r => r.Question)
            .Select(question => question.MaxBy(r => r.Number)!)
            .Where(r => r.ClosedAt != null)
            .MaxBy(r => (r.OpenedAt, r.Number));
        return new Counted(last?.Id, last?.AnswerShownAt != null, opened.Count == 0 ? 0 : opened.Max(r => r.Number));
    }

    // The guest's own answer in the round on screen, or null.
    private async Task<MyAnswer?> MineAsync(string? round, string guestId)
    {
        if (!Guid.TryParse(round, out var roundId))
        {
            return null;
        }
        var answer = await db.PollAnswers.AsNoTracking().SingleOrDefaultAsync(a => a.RoundId == roundId && a.GuestId == guestId);
        return answer is null ? null : new MyAnswer(answer.Picks, answer.Revision, ElapsedMs: answer.ElapsedMs);
    }

    private sealed record Counted(Guid? LastRound, bool LastShown, int HighestOpened);
}
