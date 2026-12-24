using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// What an edit of a question slide may change (SW-10 C4) and when the presenter's view is sent again. The rounds are
// opened by the real service; the tally, the publisher and the relay are the fakes.
[TestFixture]
[CancelAfter(60000)]
public class QuestionEditTests : PollTestFixture
{
    private const string POLL = """{"question":"Which part should we cut?","options":["The intro","The demo","The recap"]}""";

    private const string RANKING = """{"question":"What first?","items":["One","Two","Three"]}""";

    private const string POINTS = """{"question":"Where next?","options":["Speed","Tests","Docs"]}""";

    private FakePollPublisher Publisher => Factory.Services.GetRequiredService<FakePollPublisher>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakePollTallies.AddTo(services);
        FakePollPublisher.AddTo(services);
        FakeAudienceRelay.AddTo(services);
    }

    [TestCase(10, 1, "slots.max: a round is open, so max can't change; close the poll first (close_poll)")]
    [TestCase(5, 0, "slots.min: a round is open, so min can't change; close the poll first (close_poll)")]
    public async Task Update_WhenARoundIsOpenAndStepsChange_ShouldBeRefused(int max, int min, string expected)
    {
        var question = await OpenAsync();
        var published = Publisher.PublishedFor(question.Deck).Count;

        var error = await question.EditAsync(LiveQuestion.Scales(max, min));

        error.ShouldBe(expected);
        Publisher.PublishedFor(question.Deck).Count.ShouldBe(published);
    }

    [TestCase("scales", """{"question":"How true?","statements":["We know our users","We ship small","We rest"]}""", "slots.statements: a round is open, so the number of statements can't change; close the poll first (close_poll)")]
    [TestCase("scales", """{"question":"How true?","statements":["We ship small","We know our users"]}""", "slots.statements: a round is open, so the order of the statements can't change; close the poll first (close_poll)")]
    [TestCase("ranking", """{"question":"What first?","items":["One","Two","Three"],"find":"winner"}""", "slots.find: a round is open, so find can't change; close the poll first (close_poll)")]
    [TestCase("ranking", """{"question":"What first?","items":["Three","Two","One"]}""", "slots.items: a round is open, so the order of the items can't change; close the poll first (close_poll)")]
    [TestCase("points", """{"question":"Where next?","options":["Speed","Tests","Docs"],"voting":"quadratic"}""", "slots.voting: a round is open, so voting can't change; close the poll first (close_poll)")]
    [TestCase("points", """{"question":"Where next?","options":["Speed","Tests"]}""", "slots.options: a round is open, so the number of options can't change; close the poll first (close_poll)")]
    public async Task Update_WhenARoundIsOpenAndTheAnswersWouldChange_ShouldBeRefused(string layout, string slots, string expected)
    {
        var question = await OpenAsync(layout, SlotsOf(layout));

        var error = await question.EditAsync(slots);

        error.ShouldBe(expected);
    }

    [Test]
    public async Task Update_WhenARoundIsOpenAndTheLayoutChanges_ShouldBeRefused()
    {
        var question = await OpenAsync();

        var error = await question.EditAsync(RANKING, "ranking");

        error.ShouldBe("poll_open: a round of this poll is open, so the slide can't be changed to another layout; close the poll first (close_poll)");
    }

    [Test]
    public async Task Delete_WhenAQuestionsRoundIsOpen_ShouldBeRefused()
    {
        var question = await OpenAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var error = await SlideCalls.ErrorAsync(agent, "delete_slide", new { deck = question.Deck, slide = LiveQuestion.SLIDE });

        error.ShouldStartWith(PollEdits.POLL_OPEN);
        (await SlideCalls.SlidesAsync(agent, question.Deck)).Count.ShouldBe(2);
    }

    // A reword, a label or the end of a scale that the round's answers don't depend on: the big screen needs the new view
    // even when the number of texts stays the same.
    [TestCase("""{"question":"How true is it?","statements":["We know our users","We ship small"]}""")]
    [TestCase("""{"question":"How true is this?","statements":["We know who uses it","We ship small"]}""")]
    [TestCase("""{"question":"How true is this?","statements":["We know our users","We ship small"],"minLabel":"Never"}""")]
    [TestCase("""{"question":"How true is this?","statements":["We know our users","We ship small"],"maxLabel":"Always"}""")]
    public async Task Update_WhenARoundIsOpenAndOnlyWordsChange_ShouldSendTheView(string slots)
    {
        var question = await OpenAsync();
        var published = Publisher.PublishedFor(question.Deck).Count;

        (await question.EditAsync(slots)).ShouldBeNull();

        Publisher.PublishedFor(question.Deck).Skip(published).ShouldBe([LiveQuestion.SLIDE]);
    }

    [Test]
    public async Task Update_WhenNothingTheViewShowsChanges_ShouldSendNothing()
    {
        var question = await OpenAsync();
        var published = Publisher.PublishedFor(question.Deck).Count;
        published.ShouldBePositive();

        // The same slide with the default ends written out.
        (await question.EditAsync(LiveQuestion.Scales())).ShouldBeNull();

        Publisher.PublishedFor(question.Deck).Count.ShouldBe(published);
    }

    // After a close the answers' meaning may change; the view is still sent.
    [TestCase("""{"question":"How true is this?","statements":["We know our users","We ship small"],"max":10}""")]
    [TestCase("""{"question":"How true is this?","statements":["We ship small","We know our users"]}""")]
    public async Task Update_WhenTheRoundIsClosed_ShouldSaveAndSendTheView(string slots)
    {
        var question = await OpenAsync();
        await question.MoveAsync(LiveQuestion.OTHER);
        var published = Publisher.PublishedFor(question.Deck).Count;

        (await question.EditAsync(slots)).ShouldBeNull();

        Publisher.PublishedFor(question.Deck).Skip(published).ShouldBe([LiveQuestion.SLIDE]);
    }

    [Test]
    public async Task Update_WhenAPollBecomesScales_ShouldTakeTheTypesDefaults()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, "poll", POLL,
            new { pick = "upTo", max = 2, correct = 1, results = "afterClose", opens = "manual" });
        var published = Publisher.PublishedFor(question.Deck).Count;

        (await question.EditAsync(LiveQuestion.Scales(), "scales")).ShouldBeNull();

        (await SettingsAsync(question)).ShouldBe(PollSettings.Default with { Opens = PollOpens.Manual });
        Publisher.PublishedFor(question.Deck).Skip(published).ShouldBe([LiveQuestion.SLIDE]);
    }

    [Test]
    public async Task Update_WhenAQuestionBecomesAPoll_ShouldTakeThePollsDefaults()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, poll: new { results = "afterClose", opens = "manual" });
        var published = Publisher.PublishedFor(question.Deck).Count;

        (await question.EditAsync(POLL, "poll")).ShouldBeNull();

        (await SettingsAsync(question)).ShouldBe(PollSettings.Default with { Opens = PollOpens.Manual });
        Publisher.PublishedFor(question.Deck).Skip(published).ShouldBe([LiveQuestion.SLIDE]);
    }

    [Test]
    public async Task Update_WhenOneQuestionBecomesAnother_ShouldTakeTheNewTypesDefaults()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, poll: new { results = "afterClose" });
        var published = Publisher.PublishedFor(question.Deck).Count;

        (await question.EditAsync(RANKING, "ranking")).ShouldBeNull();

        (await SettingsAsync(question)).ShouldBe(PollSettings.Default);
        Publisher.PublishedFor(question.Deck).Skip(published).ShouldBe([LiveQuestion.SLIDE]);
    }

    private static string SlotsOf(string layout) => layout switch
    {
        "ranking" => RANKING,
        "points" => POINTS,
        _ => LiveQuestion.Scales(),
    };

    private async Task<LiveQuestion> OpenAsync(string layout = "scales", string? slots = null)
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, layout, slots);
        await question.MoveAsync(LiveQuestion.SLIDE);
        (await question.RoundsAsync()).Single().OpenedAt.ShouldNotBeNull();
        return question;
    }

    private async Task<PollSettings> SettingsAsync(LiveQuestion question)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (await db.Polls.AsNoTracking().SingleAsync(p => p.SlideId == question.SlideId)).ToSettings();
    }
}
