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

        var runId = Guid.Parse(quiz.Run);
        IReadOnlyList<QuizStanding>? standings = null;
        if (await MayKnowAsync(runId, quiz))
        {
            standings = await boards.OfAsync(runId);
            // Asked again: a question that closed while they were read is in them, and its answer isn't shown.
            if (!await MayKnowAsync(runId, quiz))
            {
                standings = null;
            }
        }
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
            own?.Gained,
            mine is { ElapsedMs: { } elapsed } ? new QuizGuestAnswer(mine.Picks[0], elapsed) : null);
        return new GuestPollView(activity, mine, null, false, Quiz: guest);
    }

    // Whether points and places may be told now (C10): on a leaderboard, after the last place of the winners, and elsewhere
    // once the answer to the last question that counts is shown.
    private async Task<bool> MayKnowAsync(Guid runId, QuizActivity quiz) => quiz.Stage switch
    {
        QuizStage.Board => true,
        QuizStage.Winners => quiz.Revealed >= ALL_PLACES,
        _ => await LastAnswerShownAsync(runId),
    };

    // The rounds that count are QuizCounting's: each question's last opened one, when closed. False while none has closed.
    private async Task<bool> LastAnswerShownAsync(Guid runId)
    {
        var opened = await db.PollRounds.AsNoTracking()
            .Where(r => r.QuizRunId == runId && r.Kind == PollKind.Quiz && r.OpenedAt != null)
            .Select(r => new { r.Question, r.Number, r.OpenedAt, r.ClosedAt, r.AnswerShownAt })
            .ToListAsync();
        var last = opened.GroupBy(r => r.Question)
            .Select(question => question.MaxBy(r => r.Number)!)
            .Where(r => r.ClosedAt != null)
            .MaxBy(r => (r.OpenedAt, r.Number));
        return last?.AnswerShownAt != null;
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
}
