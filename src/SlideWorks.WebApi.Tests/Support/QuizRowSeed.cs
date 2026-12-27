using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;

namespace SlideWorks.WebApi.Tests.Support;

// Writes quiz rows straight to the database, for tests only: a slide made a quiz, a run, its rounds, answers and players.
// Start from a PollSeed slide: QuizAsync makes it a quiz, then RunAsync, PlayerAsync, OpenAsync for a question, AnswerAsync
// and CloseAsync, in that order.
// Question is 1-based, as QuizSettings.Correct is; a pick is a 0-based option position, as PollAnswer.Picks is. A session
// has one unclosed quiz round at a time, so close one before the next. Stamps come from the app's clock.
public sealed class QuizRowSeed(IServiceProvider services)
{
    public const string SLOTS = """
        {"title":"On-call basics: what did you learn?","questions":[
          {"question":"Who is paged first?","options":["The primary","The manager","Everyone"]},
          {"question":"A page can wait until morning.","kind":"true-false","leaderboard":true},
          {"question":"What comes after the fix?","options":["A review","Nothing"]}]}
        """;

    // For SLOTS: speed, 20 s, on arrival, and the right options are 1 (The primary), 2 (False) and 1 (A review).
    public static QuizSettings Settings { get; } = new(QuizScoringMode.Speed, 20, PollOpens.OnArrival, [1, 2, 1]);

    // Makes the slide a quiz with these slots and settings, whatever it was, and keeps the Poll row it has.
    public async Task QuizAsync(Guid slideId, QuizSettings? settings = null, string slotsJson = SLOTS)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.Id == slideId);
        slide.Layout = QuizContent.LAYOUT;
        slide.SlotsJson = slotsJson;
        var poll = await db.Polls.SingleOrDefaultAsync(p => p.SlideId == slideId);
        if (poll is null)
        {
            poll = Poll.From(slideId, slide.DeckId, PollSettings.Default);
            db.Polls.Add(poll);
        }
        poll.Quiz = (settings ?? Settings).ToJson();
        await db.SaveChangesAsync();
    }

    public async Task<QuizRun> RunAsync(Guid slideId, Guid sessionId, int number = 1, int step = 0, QuizScoringMode scoring = QuizScoringMode.Speed)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var run = new QuizRun
        {
            Id = Guid.NewGuid(),
            SlideId = slideId,
            SessionId = sessionId,
            Number = number,
            Step = step,
            Scoring = scoring,
            StartedAt = Now(scope),
        };
        db.QuizRuns.Add(run);
        await db.SaveChangesAsync();
        return run;
    }

    // A player with the name's key as NFKC, lower case (C8). Pass fromQuestion for a name that was assigned.
    public async Task<QuizPlayer> PlayerAsync(Guid sessionId, string guestId, string name, int? fromQuestion = null)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var player = new QuizPlayer
        {
            Id = Guid.NewGuid(),
            SessionId = sessionId,
            GuestId = guestId,
            Name = name,
            NameKey = name.Normalize(NormalizationForm.FormKC).ToLowerInvariant(),
            Assigned = fromQuestion is not null,
            FromQuestion = fromQuestion,
            CreatedAt = Now(scope),
        };
        db.QuizPlayers.Add(player);
        await db.SaveChangesAsync();
        return player;
    }

    // A round waiting to open at opensAt.
    public Task<PollRound> ScheduledAsync(QuizRun run, int question, DateTimeOffset opensAt) => RoundAsync(run, question, opensAt);

    // A round opened now, with the settings' limit and the question's correct option.
    public Task<PollRound> OpenAsync(QuizRun run, int question) => RoundAsync(run, question, opensAt: null);

    // A guest's one answer in the round.
    public async Task<PollAnswer> AnswerAsync(Guid roundId, string guestId, int pick, int elapsedMs)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var answer = new PollAnswer { RoundId = roundId, GuestId = guestId, Picks = [pick], ElapsedMs = elapsedMs, Revision = 1, UpdatedAt = Now(scope) };
        db.PollAnswers.Add(answer);
        await db.SaveChangesAsync();
        return answer;
    }

    // Closes an open round with its Final counted from its answers, and shows the answer when asked.
    public async Task<PollRound> CloseAsync(Guid roundId, bool shown = false)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var round = await db.PollRounds.SingleAsync(r => r.Id == roundId);
        var slots = await db.Slides.AsNoTracking().Where(s => s.Id == round.SlideId).Select(s => s.SlotsJson).SingleAsync();
        var question = QuizContent.Of(slots).Questions[round.Question!.Value - 1];
        var picks = (await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == roundId).Select(a => a.Picks).ToListAsync()).SelectMany(p => p).ToList();
        var counts = question.Options.Select((_, position) => picks.Count(pick => pick == position)).ToList();
        var now = Now(scope);
        round.Final = new PollFinal(question.Options, counts, picks.Count, Question: question.Question);
        round.ClosedAt = now;
        round.AnswerShownAt = shown ? now : null;
        await db.SaveChangesAsync();
        return round;
    }

    private async Task<PollRound> RoundAsync(QuizRun run, int question, DateTimeOffset? opensAt)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var poll = await db.Polls.AsNoTracking().SingleAsync(p => p.SlideId == run.SlideId);
        var settings = QuizSettings.Read(poll.Quiz!)!;
        var numbers = await db.PollRounds.Where(r => r.PollId == poll.Id && r.SessionId == run.SessionId && r.Kind == PollKind.Quiz)
            .Select(r => r.Number).ToListAsync();
        DateTimeOffset? opened = opensAt is null ? Now(scope) : null;
        var limitMs = settings.Limit * 1000;
        var round = new PollRound
        {
            Id = Guid.NewGuid(),
            PollId = poll.Id,
            Kind = PollKind.Quiz,
            SlideId = run.SlideId,
            SessionId = run.SessionId,
            Number = numbers.Count == 0 ? 1 : numbers.Max() + 1,
            QuizRunId = run.Id,
            Question = question,
            Correct = settings.Correct[question - 1],
            OpensAt = opensAt,
            OpenedAt = opened,
            LimitMs = limitMs,
            ClosesAt = opened?.AddMilliseconds(limitMs),
        };
        db.PollRounds.Add(round);
        await db.SaveChangesAsync();
        return round;
    }

    private static DateTimeOffset Now(AsyncServiceScope scope) => scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
}
