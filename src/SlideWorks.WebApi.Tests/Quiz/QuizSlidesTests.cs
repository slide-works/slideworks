using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// IQuizSlides (C4, C5): the one reader of whether a slide is a quiz.
[TestFixture]
public class QuizSlidesTests : PollTestFixture
{
    private Func<IReadOnlyList<string>> _logged = null!;

    private QuizRowSeed Quiz => new(Factory.Services);

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        var log = CapturingLoggerProvider.Replace<QuizSlides>(services);
        _logged = () => log.Lines;
    }

    [Test]
    public async Task Find_WhenTheSlideIsAQuiz_ShouldReturnItsContentAndSettings()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);

        var found = await FindAsync(seeded.DeckId, seeded.Slide);

        found.ShouldNotBeNull();
        found.Slide.Id.ShouldBe(seeded.SlideId);
        found.Content.Title.ShouldBe("On-call basics: what did you learn?");
        found.Content.Questions.Count.ShouldBe(3);
        found.Settings.Correct.ShouldBe([1, 2, 1]);
    }

    [Test]
    public async Task Find_WhenThereIsNoSettingsRow_ShouldBeNull()
    {
        var seeded = await SeedPollAsync();
        await Rows.LayoutAsync(await OtherSlideIdAsync(seeded), "quiz", """{"title":"A template's own quiz"}""");
        await Rows.LayoutAsync(seeded.SlideId, "quiz", QuizRowSeed.SLOTS);

        var noRow = await FindAsync(seeded.DeckId, seeded.OtherSlide);
        var rowWithoutQuiz = await FindAsync(seeded.DeckId, seeded.Slide);

        noRow.ShouldBeNull();
        rowWithoutQuiz.ShouldBeNull();
    }

    [Test]
    public async Task Find_WhenTheLayoutIsNotQuiz_ShouldBeNull()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        await Rows.LayoutAsync(seeded.SlideId, "poll", """{"question":"Which?","options":["One","Two"]}""");

        (await FindAsync(seeded.DeckId, seeded.Slide)).ShouldBeNull();
    }

    [TestCase("not json")]
    [TestCase("null")]
    [TestCase("""{"scoring":"speed","limit":20,"opens":"onArrival"}""")]
    [TestCase("""{"scoring":"golf","limit":20,"opens":"onArrival","correct":[1,2,1]}""")]
    [TestCase("""{"scoring":"speed","limit":0,"opens":"onArrival","correct":[1,2,1]}""")]
    public async Task Find_WhenTheColumnIsBroken_ShouldBeNull(string column)
    {
        var (seeded, found, line) = await FindWithColumnAsync(column);

        found.ShouldBeNull();
        line.ShouldBe($"{typeof(QuizSlides).FullName}: The quiz settings of slide {seeded.SlideId} of deck {seeded.DeckId} can't be read");
    }

    [TestCase("""{"scoring":"speed","limit":20,"opens":"onArrival","correct":[1,2]}""")]
    [TestCase("""{"scoring":"speed","limit":20,"opens":"onArrival","correct":[1,3,1]}""")]
    public async Task Find_WhenTheAnswersDoNotFit_ShouldBeNull(string column)
    {
        var (seeded, found, line) = await FindWithColumnAsync(column);

        found.ShouldBeNull();
        line.ShouldBe($"{typeof(QuizSlides).FullName}: The quiz settings of slide {seeded.SlideId} of deck {seeded.DeckId} don't fit its questions");
    }

    [TestCase("""{"title":"Gone"}""")]
    [TestCase("""{"title":"No list","questions":"none"}""")]
    [TestCase("""{"title":"No options","questions":[{"question":"Which?"}]}""")]
    public async Task Find_WhenTheSlotsNoLongerListQuestions_ShouldBeNull(string slots)
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        await Rows.LayoutAsync(seeded.SlideId, "quiz", slots);

        var found = await FindAsync(seeded.DeckId, seeded.Slide);

        found.ShouldBeNull();
        _logged().Where(l => l.Contains(seeded.DeckId, StringComparison.Ordinal)).ShouldHaveSingleItem()
            .ShouldBe($"{typeof(QuizSlides).FullName}: The questions of slide {seeded.SlideId} of deck {seeded.DeckId} can't be read");
    }

    // A quiz that reads well until its column is replaced, what FindAsync then gives and the one line it logs for the deck.
    // The callers compare the whole line, so it holds nothing of what the slide or its settings say.
    private async Task<(SeededPoll Seeded, QuizSlide? Found, string Line)> FindWithColumnAsync(string column)
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        (await FindAsync(seeded.DeckId, seeded.Slide)).ShouldNotBeNull();
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Polls.SingleAsync(p => p.SlideId == seeded.SlideId)).Quiz = column;
            await db.SaveChangesAsync();
        }

        var found = await FindAsync(seeded.DeckId, seeded.Slide);

        var line = _logged().Where(l => l.Contains(seeded.DeckId, StringComparison.Ordinal)).ShouldHaveSingleItem();
        return (seeded, found, line);
    }

    private async Task<Guid> OtherSlideIdAsync(SeededPoll seeded)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Slides.Where(s => s.DeckId == seeded.DeckId && s.Position == seeded.OtherSlide - 1).Select(s => s.Id).SingleAsync();
    }

    private async Task<QuizSlide?> FindAsync(string deckId, int slide)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IQuizSlides>().FindAsync(deckId, slide);
    }
}
