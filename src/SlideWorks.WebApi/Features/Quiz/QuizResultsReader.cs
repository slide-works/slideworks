using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Quiz;

// Who picked what (C14), worked out from the rows by the rules the room's leaderboard uses (C9): QuizCounting and
// QuizStandings. What was asked comes from each round's Final, Correct and LimitMs, so an edited or deleted slide reads as it
// ran. Names are the players' names now. It checks no access: the caller does, before the call, because the answer holds
// names and correct options. Every read is untracked and the number of queries doesn't grow with the players or the
// questions. Nothing it reads is logged.
[RegisterPerRequest]
public class QuizResultsReader(AppDbContext db, IDisplayDates dates)
{
    private static readonly string[] TRUE_FALSE = ["True", "False"];

    // The deck's played quizzes, newest first.
    public async Task<IReadOnlyList<PlayedQuiz>> ListAsync(string deckId) => await PlayedAsync(deckId, run: null);

    // Null when the run isn't a played quiz of this deck.
    public async Task<PlayedQuiz?> FindAsync(string deckId, Guid run) => (await PlayedAsync(deckId, run)).SingleOrDefault();

    public async Task<QuizResults> ReadAsync(PlayedQuiz quiz)
    {
        var rounds = await db.PollRounds.AsNoTracking().Where(r => r.QuizRunId == quiz.Run && r.OpenedAt != null).ToListAsync();
        var counting = QuizCounting.CountingRounds(rounds);
        var ids = counting.Select(r => r.Id).ToList();
        var answers = await db.PollAnswers.AsNoTracking().Where(a => ids.Contains(a.RoundId))
            .Select(a => new PollAnswer { RoundId = a.RoundId, GuestId = a.GuestId, Picks = a.Picks, ElapsedMs = a.ElapsedMs })
            .ToListAsync();
        var players = await PlayersOfAsync(quiz, answers);
        var scored = QuizCounting.Rounds(counting, answers, players);
        var names = players.ToDictionary(p => p.Id, p => p.Name);
        // The columns go by question, whatever order they were played in.
        var asked = counting.Zip(scored, (round, score) => (Round: round, Score: score)).OrderBy(q => q.Round.Question).ToList();

        var people = QuizStandings.Of(scored, QuizCounting.Entrants(players), quiz.Scoring)
            .Select(standing => new QuizResultsPerson(
                names[standing.Player],
                standing.Place,
                standing.Points,
                standing.TimeMs,
                [.. asked.Select(q => AnswerOf(q.Score, standing.Player))]))
            .ToList();
        return new QuizResults(quiz.Title, dates.Format(quiz.StartedAt), quiz.Scoring, [.. asked.Select(q => QuestionOf(q.Round))], people);
    }

    private async Task<IReadOnlyList<PlayedQuiz>> PlayedAsync(string deckId, Guid? run)
    {
        var found = await (
            from played in db.QuizRuns.AsNoTracking()
            join session in db.AudienceSessions on played.SessionId equals session.Id
            join slide in db.Slides on played.SlideId equals slide.Id
            join deck in db.Decks on session.DeckId equals deck.Id
            where session.DeckId == deckId && (run == null || played.Id == run)
            select new { played.Id, played.SlideId, played.SessionId, played.StartedAt, played.Scoring, slide.SlotsJson, DeckTitle = deck.Title })
            .ToListAsync();
        var counted = await CountedAsync([.. found.Select(r => r.Id)]);
        return
        [
            .. found.Where(r => counted.Contains(r.Id)).OrderByDescending(r => r.StartedAt).ThenBy(r => r.Id)
                .Select(r => new PlayedQuiz(r.Id, r.SlideId, r.SessionId, r.StartedAt, r.Scoring, TitleOf(r.SlotsJson) ?? r.DeckTitle)),
        ];
    }

    // The runs with something to count, by the leaderboard's own rule: a run whose only closed question is being asked again
    // has nothing yet.
    private async Task<IReadOnlySet<Guid>> CountedAsync(IReadOnlyList<Guid> runs)
    {
        var rounds = await db.PollRounds.AsNoTracking()
            .Where(r => r.QuizRunId != null && runs.Contains(r.QuizRunId.Value) && r.OpenedAt != null)
            .Select(r => new PollRound { QuizRunId = r.QuizRunId, Question = r.Question, Number = r.Number, OpenedAt = r.OpenedAt, ClosedAt = r.ClosedAt })
            .ToListAsync();
        return rounds.GroupBy(r => r.QuizRunId!.Value)
            .Where(run => QuizCounting.CountingRounds(run).Count > 0)
            .Select(run => run.Key)
            .ToHashSet();
    }

    // The session's players, as the room's leaderboard counts them. A later run of the same slide ends this one: someone who
    // only came after it had started, and answered nothing in this one, isn't part of it. Another quiz slide's run ends
    // nothing, as one is made just by arriving at its slide.
    private async Task<IReadOnlyList<Data.QuizPlayer>> PlayersOfAsync(PlayedQuiz quiz, IReadOnlyList<PollAnswer> answers)
    {
        var starts = await db.QuizRuns.AsNoTracking().Where(r => r.SessionId == quiz.SessionId && r.SlideId == quiz.SlideId).Select(r => r.StartedAt).ToListAsync();
        var next = starts.Where(start => start > quiz.StartedAt).DefaultIfEmpty(DateTimeOffset.MaxValue).Min();
        var players = await db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == quiz.SessionId)
            .Select(p => new Data.QuizPlayer { Id = p.Id, GuestId = p.GuestId, Name = p.Name, NameKey = p.NameKey, CreatedAt = p.CreatedAt })
            .ToListAsync();
        var answered = answers.Select(a => a.GuestId).ToHashSet(StringComparer.Ordinal);
        return [.. players.Where(p => p.CreatedAt < next || answered.Contains(p.GuestId))];
    }

    private static QuizResultsAnswer AnswerOf(QuizCountingRound round, Guid player)
        => round.Answers.TryGetValue(player, out var answer)
            ? new QuizResultsAnswer(answer.Pick, answer.Pick == round.CorrectOption, answer.ElapsedMs)
            : new QuizResultsAnswer(null, false, null);

    // A true-false question is stored with two options without text (C4). One whose slide no longer read at its close has no
    // text at all, and stays so.
    private static QuizResultsQuestion QuestionOf(PollRound round)
    {
        var final = round.Final!;
        var question = final.Question ?? "";
        var trueFalse = question.Length > 0 && final.Options.Count == TRUE_FALSE.Length && final.Options.All(o => o.Length == 0);
        return new QuizResultsQuestion(round.Question!.Value, question, trueFalse ? TRUE_FALSE : final.Options, round.Correct!.Value, final.Counts);
    }

    private static string? TitleOf(string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        return slots.RootElement.TryGetProperty("title", out var title) && title.ValueKind == JsonValueKind.String
            ? title.GetString()
            : null;
    }
}
