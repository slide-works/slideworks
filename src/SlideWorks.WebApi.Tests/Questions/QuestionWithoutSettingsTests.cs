using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// A slide on a question's layout with no settings row: one made on a template's own layout of that name, before the app had
// the question. Its slots are the old layout's. Its owner must be able to move, change and delete it.
[TestFixture]
[CancelAfter(60000)]
public class QuestionWithoutSettingsTests : PollTestFixture
{
    private const string QUOTE = """{"quote":"Keep","attribution":"Sam Rivera"}""";

    private const string POLL = """{"question":"Where next?","options":["North","South"]}""";

    private static readonly TestCaseData[] _targets =
    [
        new TestCaseData(GuessQuestion.LAYOUT, "bullets", """{"headline":"Keep","items":["One","Two"]}""", null),
        new TestCaseData(ScalesQuestion.LAYOUT, "quote", QUOTE, null),
        new TestCaseData(GridQuestion.LAYOUT, "poll", POLL, PollResults.Live),
        new TestCaseData(PinQuestion.LAYOUT, "guess", QuestionSeed.GUESS, QuestionTypes.Find(GuessQuestion.LAYOUT)!.DefaultResults),
        new TestCaseData(GuessQuestion.LAYOUT, "grid", QuestionSeed.GRID, QuestionTypes.Find(GridQuestion.LAYOUT)!.DefaultResults),
        // The same layout, given the slots it takes now.
        new TestCaseData(GridQuestion.LAYOUT, "grid", QuestionSeed.GRID, QuestionTypes.Find(GridQuestion.LAYOUT)!.DefaultResults),
    ];

    [TestCaseSource(nameof(_targets))]
    public async Task UpdateSlide_WhenAQuestionSlideHasNoSettings_ShouldChangeIt(string from, string to, string slots, PollResults? results)
    {
        var question = await WithoutSettingsAsync(from);

        (await question.EditAsync(slots, to)).ShouldBeNull();

        var row = await SettingsRowAsync(question);
        (row?.Results).ShouldBe(results);
    }

    [Test]
    public async Task UpdatePoll_WhenAQuestionSlideHasNoSettings_ShouldSayWhatToDo()
    {
        var question = await WithoutSettingsAsync(GridQuestion.LAYOUT);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);

        var error = await SlideCalls.ErrorAsync(agent, "update_poll", new { deck = question.Deck, slide = LiveQuestion.SLIDE, results = "live" });

        error.ShouldBe("slide: slide 2 has no grid settings yet; save it with update_slide, giving the grid layout's slots (list_layouts shows them), or move it to another layout");
        (await question.EditAsync(QuestionSeed.GRID, GridQuestion.LAYOUT)).ShouldBeNull();
        await SlideCalls.OkAsync(agent, "update_poll", new { deck = question.Deck, slide = LiveQuestion.SLIDE, results = "live" });
    }

    [TestCase("move_slide")]
    [TestCase("delete_slide")]
    public async Task MoveAndDelete_WhenAQuestionSlideHasNoSettings_ShouldWork(string tool)
    {
        var question = await WithoutSettingsAsync(GuessQuestion.LAYOUT);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);

        object arguments = tool == "move_slide"
            ? new { deck = question.Deck, slide = LiveQuestion.SLIDE, to = 1 }
            : new { deck = question.Deck, slide = LiveQuestion.SLIDE };

        var result = await SlideCalls.OkAsync(agent, tool, arguments);

        result.GetProperty("revision").GetInt64().ShouldBePositive();
    }

    private async Task<LiveQuestion> WithoutSettingsAsync(string layout)
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.DeckId == question.Deck && s.DeletedAt == null && s.Position == LiveQuestion.SLIDE - 1);
        slide.Layout = layout;
        slide.SlotsJson = """{"title":"An old layout's own slot"}""";
        db.Polls.Remove(await db.Polls.SingleAsync(p => p.SlideId == slide.Id));
        await db.SaveChangesAsync();
        return question;
    }

    private async Task<Poll?> SettingsRowAsync(LiveQuestion question)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Polls.AsNoTracking().SingleOrDefaultAsync(p => p.DeckId == question.Deck && p.Kind == PollKind.Slide);
    }
}
