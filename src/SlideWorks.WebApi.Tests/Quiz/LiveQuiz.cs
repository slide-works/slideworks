using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// A live deck whose poll slide was made a quiz with a run, and the rows a test changes as running the quiz would. Every
// secret carries a marker of its own, so a test can search what was sent for it. The steps of Slots are: 0 start,
// 1 question 1, 2 its leaderboard, 3 question 2, 4 question 3, 5 to 8 the winners.
public sealed record LiveQuiz(IServiceProvider Services, SeededPoll Deck, QuizRun Run)
{
    public const int STEPS = 8;
    public const string Q1 = "ONE-TEXT";
    public const string Q2 = "TWO-TEXT";
    public const string Q3 = "THREE-TEXT";

    public static readonly string[] Q1_OPTIONS = ["ONE-OPT-A", "ONE-OPT-B", "ONE-OPT-C"];
    public static readonly string[] Q3_OPTIONS = ["THREE-OPT-A", "THREE-OPT-B"];

    public const string SLOTS = """
        {"title":"Quiz title","questions":[
          {"question":"ONE-TEXT","options":["ONE-OPT-A","ONE-OPT-B","ONE-OPT-C"],"leaderboard":true},
          {"question":"TWO-TEXT","kind":"true-false"},
          {"question":"THREE-TEXT","options":["THREE-OPT-A","THREE-OPT-B"]}]}
        """;

    public QuizRowSeed Seed => new(Services);

    public static async Task<LiveQuiz> CreateAsync(IServiceProvider services, SeededPoll deck)
    {
        var seed = new QuizRowSeed(services);
        await seed.QuizAsync(deck.SlideId, slotsJson: SLOTS);
        var quiz = new LiveQuiz(services, deck, await seed.RunAsync(deck.SlideId, deck.SessionId));
        // The seed leaves the poll slide's step count; the feed clamps the presenter's step to it.
        await quiz.ChangeAsync(db => db.Slides.Where(s => s.Id == deck.SlideId).ExecuteUpdateAsync(s => s.SetProperty(x => x.Steps, STEPS)));
        return quiz;
    }

    // Saves the run's step, as arriving at it does, without moving the presenter.
    public Task RunStepAsync(int step) => ChangeAsync(db => db.QuizRuns.Where(r => r.Id == Run.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.Step, step)));

    public Task ShowAsync(Guid roundId, DateTimeOffset at)
        => ChangeAsync(db => db.PollRounds.Where(r => r.Id == roundId).ExecuteUpdateAsync(s => s.SetProperty(r => r.AnswerShownAt, at)));

    // Corrects a closed round's answer: its Final stays as it was.
    public Task CorrectAsync(Guid roundId, int option)
        => ChangeAsync(db => db.PollRounds.Where(r => r.Id == roundId).ExecuteUpdateAsync(s => s.SetProperty(r => r.Correct, option)));

    public Task ScoringAsync(QuizScoringMode scoring)
        => ChangeAsync(db => db.QuizRuns.Where(r => r.Id == Run.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.Scoring, scoring)));

    public Task DropAsync(PollRound round, DateTimeOffset at)
        => ChangeAsync(db => db.PollRounds.Where(r => r.Id == round.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.ClosedAt, at)));

    public Task SlotsAsync(string slotsJson)
        => ChangeAsync(db => db.Slides.Where(s => s.Id == Deck.SlideId).ExecuteUpdateAsync(s => s.SetProperty(x => x.SlotsJson, slotsJson)));

    public Task SettingsAsync(string json)
        => ChangeAsync(db => db.Polls.Where(p => p.SlideId == Deck.SlideId && p.Kind == PollKind.Slide).ExecuteUpdateAsync(s => s.SetProperty(p => p.Quiz, json)));

    private async Task ChangeAsync(Func<AppDbContext, Task> change)
    {
        await using var scope = Services.CreateAsyncScope();
        await change(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
