using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// What PollReader reads of a question slide (SW-10): the slide, its texts and whether a round still fits it.
[TestFixture]
public class PollReaderQuestionTests : PollTestFixture
{
    private const string SCALES = """{"question":"How true is this?","statements":["We know our users","We ship small"]}""";

    [Test]
    public async Task Slide_WhenScales_ShouldReadItsStatements()
    {
        var seeded = await SeedPollAsync();
        await Rows.LayoutAsync(seeded.SlideId, "scales", SCALES);

        await using var scope = Factory.Services.CreateAsyncScope();
        var found = await scope.ServiceProvider.GetRequiredService<PollReader>().SlideAsync(seeded.DeckId, seeded.Slide);

        found.ShouldNotBeNull();
        var (question, texts) = PollReader.ContentOf(found.Value.Slide.Layout, found.Value.Slide.SlotsJson);
        question.ShouldBe("How true is this?");
        texts.ShouldBe(["We know our users", "We ship small"]);
        PollReader.ShapeOf(found.Value.Slide.Layout, found.Value.Slide.SlotsJson).ShouldBe("scales:2:1:5");
    }

    [Test]
    public async Task Slide_WhenItRunsNoRounds_ShouldBeNull()
    {
        var seeded = await SeedPollAsync();

        await using var scope = Factory.Services.CreateAsyncScope();
        var reader = scope.ServiceProvider.GetRequiredService<PollReader>();

        (await reader.SlideAsync(seeded.DeckId, seeded.Slide)).ShouldNotBeNull();
        (await reader.SlideAsync(seeded.DeckId, seeded.OtherSlide)).ShouldBeNull();
    }

    [TestCase("scales:2:1:5", "scales:2:1:10")]
    [TestCase("scales:2:1:5", null)]
    [TestCase(null, "scales:2:1:5")]
    public void IsCurrent_WhenShapesDiffer_ShouldBeFalse(string? opened, string? now)
    {
        PollReader.IsCurrent(new PollRound { Shape = opened }, now).ShouldBeFalse();
    }

    [TestCase(null)]
    [TestCase("scales:2:1:5")]
    public void IsCurrent_WhenShapesMatch_ShouldBeTrue(string? shape)
    {
        PollReader.IsCurrent(new PollRound { Shape = shape }, shape).ShouldBeTrue();
    }
}
