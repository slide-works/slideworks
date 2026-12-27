using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// What the quiz round tests share: a live deck whose second slide is QuizRowSeed's quiz, the presenter on it, IQuizRounds
// driven as its callers drive it, and the rows read back. The views, the publisher and the relay are fakes. The app's own
// quiz deadline source is taken out, so the test is the only clock: it opens and closes through OpenDueAsync and
// CloseDueAsync, or through a source of its own.
public abstract class QuizRoundFixture : PollTestFixture
{
    // QuizRowSeed.SLOTS as steps: the start, questions 1 and 2, the leaderboard, question 3, then the winners.
    protected const int START = 0;
    protected const int Q1 = 1;
    protected const int Q2 = 2;
    protected const int BOARD = 3;
    protected const int Q3 = 4;
    protected const int WINNERS = 5;

    protected QuizRowSeed Quiz => new(Factory.Services);

    protected FakePollPublisher Publisher => Factory.Services.GetRequiredService<FakePollPublisher>();

    protected FakeAudienceRelay Relay => Factory.Services.GetRequiredService<FakeAudienceRelay>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakePollPublisher.AddTo(services);
        FakeAudienceRelay.AddTo(services);
        FakeQuizViews.AddTo(services);
        services.Remove(services.Single(d => d.ServiceType == typeof(IRoundDeadlineSource) && d.ImplementationType == typeof(QuizDeadlineSource)));
    }

    protected async Task<SeededPoll> SeedQuizAsync(QuizSettings? settings = null)
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId, settings);
        Factory.Services.GetRequiredService<FakeQuizViews>().SetControl(
            seeded.DeckId, seeded.Slide, new PollControlView(1, seeded.Slide, null, 1, PollPhase.Draft, PollSettings.Default, "", [], 0, 0, [], false, false, false, []));
        return seeded;
    }

    protected async Task<T> WithAsync<T>(Func<IServiceProvider, Task<T>> act)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await act(scope.ServiceProvider);
    }

    protected Task<T> RoundsAsync<T>(Func<IQuizRounds, Task<T>> act) => WithAsync(services => act(services.GetRequiredService<IQuizRounds>()));

    protected Task RunAsync(Func<IQuizRounds, Task> act) => RoundsAsync(async rounds =>
    {
        await act(rounds);
        return true;
    });

    protected Task<T> DbAsync<T>(Func<AppDbContext, Task<T>> read) => WithAsync(services => read(services.GetRequiredService<AppDbContext>()));

    // The presenter is put on the step and the arrival rule told, as the quiz's observer does.
    protected Task ArriveAsync(SeededPoll seeded, int step, int? slide = null)
    {
        var at = slide ?? seeded.Slide;
        Presentations.Set(SettablePresentations.At(seeded.DeckId, at, step));
        return RunAsync(rounds => rounds.ArriveAsync(seeded.DeckId, at, step));
    }

    // On a question, its Get ready over and the round opened by the clock.
    protected async Task<PollRound> ArriveAndOpenAsync(SeededPoll seeded, int step)
    {
        await ArriveAsync(seeded, step);
        var round = await LastRoundAsync(seeded);
        Clock.Advance(TimeSpan.FromSeconds(3));
        (await RoundsAsync(rounds => rounds.OpenDueAsync(round.Id))).ShouldBeTrue();
        return await RoundAsync(round.Id);
    }

    protected Task<List<PollRound>> QuizRoundsAsync(SeededPoll seeded)
        => DbAsync(db => db.PollRounds.AsNoTracking()
            .Where(r => r.SessionId == seeded.SessionId && r.Kind == PollKind.Quiz).OrderBy(r => r.Number).ToListAsync());

    protected async Task<PollRound> LastRoundAsync(SeededPoll seeded) => (await QuizRoundsAsync(seeded))[^1];

    protected Task<PollRound> RoundAsync(Guid id) => DbAsync(db => db.PollRounds.AsNoTracking().SingleAsync(r => r.Id == id));

    protected Task<QuizRun> CurrentRunAsync(SeededPoll seeded)
        => DbAsync(db => db.QuizRuns.AsNoTracking().Where(r => r.SessionId == seeded.SessionId).OrderByDescending(r => r.Number).FirstAsync());

    protected async Task<QuizActionRequest> AtAsync(SeededPoll seeded, int question)
        => new((await CurrentRunAsync(seeded)).Id.ToString(), question);

    protected Task<int> OpenedInTheLogAsync(SeededPoll seeded, string start)
        => DbAsync(db => db.ActivityEntries.AsNoTracking().CountAsync(e => e.DeckId == seeded.DeckId && e.Summary.StartsWith(start)));

    protected Task<int> EndLiveStatusAsync(SeededPoll seeded)
        => WithAsync(async _ => (int)(await Client.DeleteAsync($"/api/decks/{seeded.DeckId}/live")).StatusCode);

    // The run's counting rounds as standings see them (C9).
    protected Task<IReadOnlyList<QuizCountingRound>> CountingAsync(SeededPoll seeded)
        => DbAsync(async db =>
        {
            var run = await db.QuizRuns.AsNoTracking().Where(r => r.SessionId == seeded.SessionId).OrderByDescending(r => r.Number).FirstAsync();
            var rounds = await db.PollRounds.AsNoTracking().Where(r => r.QuizRunId == run.Id).ToListAsync();
            var ids = rounds.Select(r => r.Id).ToList();
            var answers = await db.PollAnswers.AsNoTracking().Where(a => ids.Contains(a.RoundId)).ToListAsync();
            var players = await db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == seeded.SessionId).ToListAsync();
            return QuizCounting.Rounds(rounds, answers, players);
        });
}
