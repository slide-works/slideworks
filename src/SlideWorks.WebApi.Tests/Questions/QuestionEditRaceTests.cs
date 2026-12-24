using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Questions;

// A slide edit and an open that cross (SW-10 C4). Each side in turn is held inside its transaction after its write, and the
// other started: only poll:<deck id> makes it wait. Postgres only, because SQLite runs one writer at a time whatever the
// code locks.
[TestFixture]
[NeedsPostgres]
[CancelAfter(60000)]
public class QuestionEditRaceTests : PollTestFixture
{
    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(30);

    private readonly AdvisoryLockWatch _locks = new();
    private readonly WriteHold _slideUpdate = new(WriteHold.Writes("UPDATE", "Slides"), WriteHold.Writes("INSERT", "PollRounds"));
    private readonly WriteHold _roundInsert = new(WriteHold.Writes("INSERT", "PollRounds"), WriteHold.Writes("UPDATE", "Slides"));

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _slideUpdate, _roundInsert));

    [TearDown]
    public void LetGo()
    {
        _slideUpdate.Disarm();
        _roundInsert.Disarm();
    }

    [Test]
    public async Task Open_WhenAnEditIsSavingAnotherShape_ShouldOpenWithTheNewOne()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        _locks.Watch(WebApi.Features.Polls.Polls.DeckLock(question.Deck));
        _slideUpdate.Arm(_locks.SecondAsked);

        var edit = question.EditAsync(LiveQuestion.Scales(max: 10));
        await Bounded.AwaitAsync(_slideUpdate.Engaged, "the edit's write", _bound);
        var open = Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/open", null);

        (await edit).ShouldBeNull();
        (await open).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await question.RoundsAsync()).Single().Shape.ShouldBe("scales:2:1:10");
    }

    [Test]
    public async Task Delete_WhenARoundIsOpening_ShouldBeRefused()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        _locks.Watch(WebApi.Features.Polls.Polls.DeckLock(question.Deck));
        _roundInsert.Arm(_locks.SecondAsked);

        var open = Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/open", null);
        await Bounded.AwaitAsync(_roundInsert.Engaged, "the open's insert", _bound);
        var delete = agent.CallToolAsync("delete_slide", new { deck = question.Deck, slide = LiveQuestion.SLIDE });

        (await open).StatusCode.ShouldBe(HttpStatusCode.OK);
        var (isError, json) = await delete;
        isError.ShouldBeTrue(json.ToString());
        json.GetString()!.ShouldStartWith(PollEdits.POLL_OPEN);
    }

    // A layout that runs no rounds, so nothing after the open-round check takes the lock.
    [Test]
    public async Task ChangeLayout_WhenARoundIsOpening_ShouldBeRefused()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        _locks.Watch(WebApi.Features.Polls.Polls.DeckLock(question.Deck));
        _roundInsert.Arm(_locks.SecondAsked);

        var open = Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/open", null);
        await Bounded.AwaitAsync(_roundInsert.Engaged, "the open's insert", _bound);
        var edit = question.EditAsync("""{"quote":"Keep","attribution":"Sam Rivera"}""", "quote");

        (await open).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await edit).ShouldNotBeNull().ShouldStartWith(PollEdits.POLL_OPEN);
    }

    [Test]
    public async Task Update_WhenARoundIsOpening_ShouldBeRefused()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        _locks.Watch(WebApi.Features.Polls.Polls.DeckLock(question.Deck));
        _roundInsert.Arm(_locks.SecondAsked);

        var open = Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/open", null);
        await Bounded.AwaitAsync(_roundInsert.Engaged, "the open's insert", _bound);
        var edit = question.EditAsync(LiveQuestion.Scales(max: 10));

        (await open).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await edit).ShouldNotBeNull().ShouldStartWith("slots.max: a round is open");
        (await question.RoundsAsync()).Single().Shape.ShouldBe("scales:2:1:5");
    }
}
