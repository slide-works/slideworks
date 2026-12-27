using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Questions;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Slides;

// A slide on the quiz layout with no quiz settings: one made on a template's own `quiz` layout, before the app had the
// quiz. Its slots are the old layout's. Its owner must be able to move, change and delete it.
[TestFixture]
[CancelAfter(60000)]
public class QuizWithoutSettingsTests : PollTestFixture
{
    private const string BULLETS = """{"headline":"Keep","items":["One","Two"]}""";

    [Test]
    public async Task UpdateSlide_WhenAQuizSlideHasNoSettings_ShouldChangeIt()
    {
        var slide = await WithoutSettingsAsync();

        (await slide.EditAsync(BULLETS, "bullets")).ShouldBeNull();
    }

    [TestCase("move_slide")]
    [TestCase("delete_slide")]
    public async Task MoveAndDelete_WhenAQuizSlideHasNoSettings_ShouldWork(string tool)
    {
        var slide = await WithoutSettingsAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);

        object arguments = tool == "move_slide"
            ? new { deck = slide.Deck, slide = LiveQuestion.SLIDE, to = 1 }
            : new { deck = slide.Deck, slide = LiveQuestion.SLIDE };

        var result = await SlideCalls.OkAsync(agent, tool, arguments);

        result.GetProperty("revision").GetInt64().ShouldBePositive();
    }

    private async Task<LiveQuestion> WithoutSettingsAsync()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.DeckId == question.Deck && s.DeletedAt == null && s.Position == LiveQuestion.SLIDE - 1);
        slide.Layout = "quiz";
        slide.SlotsJson = """{"title":"An old layout's own slot"}""";
        db.Polls.Remove(await db.Polls.SingleAsync(p => p.SlideId == slide.Id));
        await db.SaveChangesAsync();
        return question;
    }
}
