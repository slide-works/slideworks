using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// A corrected answer that crosses a presenter's action (C6, C7). The first racer is held inside its transaction after its
// write and the other started: only poll:<deck id> makes it wait. Postgres only, because SQLite runs one writer at a time
// whatever the code locks.
[TestFixture]
[NeedsPostgres]
[CancelAfter(60000)]
public class QuizEditRaceTests : QuizRoundFixture
{
    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(30);

    private readonly AdvisoryLockWatch _locks = new();
    private readonly WriteHold _hold = new(sql => WriteHold.Writes("UPDATE", "PollRounds")(sql) || WriteHold.Writes("INSERT", "PollRounds")(sql));

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _hold));
    }

    [TearDown]
    public void LetGo() => _hold.Disarm();

    [Test]
    public async Task Update_WhenTheQuestionIsClosing_ShouldCorrectTheClosedRound()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAndOpenAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        Watch(seeded);

        var close = RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));
        await Bounded.AwaitAsync(_hold.Engaged, "the close's write", _bound);
        var edit = CorrectAsync(seeded, [3, 2, 1]);

        await close;
        (await edit).ShouldBeNull();
        var round = (await QuizRoundsAsync(seeded)).Single();
        round.ClosedAt.ShouldNotBeNull();
        round.Correct.ShouldBe(3);
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task Update_WhenTheQuestionIsReplayed_ShouldCorrectBeforeItOrBeRefused(bool editFirst)
    {
        var seeded = await SeedQuizAsync();
        var first = await ArriveAndOpenAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        await RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));
        Watch(seeded);
        Func<Task<string?>> edit = () => CorrectAsync(seeded, [3, 2, 1]);
        Func<Task<string?>> replay = async () =>
        {
            await RunAsync(rounds => rounds.ReplayAsync(seeded.DeckId, seeded.Slide, at));
            return null;
        };

        var one = (editFirst ? edit : replay)();
        await Bounded.AwaitAsync(_hold.Engaged, "the first racer's write", _bound);
        var two = (editFirst ? replay : edit)();
        await Bounded.AwaitAsync(Task.WhenAll(one, two), "the race", _bound);

        var refusal = await (editFirst ? one : two);
        var rounds = await QuizRoundsAsync(seeded);
        rounds.Count.ShouldBe(2);
        if (editFirst)
        {
            refusal.ShouldBeNull();
            rounds.Single(r => r.Id == first.Id).Correct.ShouldBe(3);
        }
        else
        {
            refusal.ShouldNotBeNull().ShouldStartWith(PollEdits.POLL_OPEN);
            rounds.Single(r => r.Id == first.Id).Correct.ShouldBe(1);
        }
    }

    private void Watch(SeededPoll seeded)
    {
        _locks.Watch(WebApi.Features.Polls.Polls.DeckLock(seeded.DeckId));
        _hold.Arm(_locks.SecondAsked);
    }

    // update_slide with a new key and the slots as they are: the tool's error, or null when it was saved.
    private async Task<string?> CorrectAsync(SeededPoll seeded, int[] correct)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var slide = (await SlideCalls.SlidesAsync(agent, seeded.DeckId))[seeded.Slide - 1];
        var (isError, json) = await agent.CallToolAsync("update_slide", new
        {
            deck = seeded.DeckId,
            slide = seeded.Slide,
            revision = slide.GetProperty("revision").GetInt64(),
            slots = slide.GetProperty("slots"),
            quiz = new { correct },
        });
        return isError ? json.GetString() : null;
    }
}
