using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Quiz;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The talk's quizzes as the results give them (SW-12 K2, K4), from rows written by QuizRowSeed. QuizRowSeed.SLOTS has three
// questions whose right options are the first, the second and the first.
[TestFixture]
public class QuizTalkResultsTests : QuizResultsFixture
{
    [Test]
    public async Task Talk_WhenAQuizWasPlayed_ShouldGiveThreePlacesAndTotals()
    {
        var seeded = await SeedQuizAsync();
        var run = await PlayedByFourAsync(seeded);

        var item = (await ReadAsync(seeded, live: false)).Single();

        var id = seeded.SlideId.ToString();
        (item.Id, item.Quick, item.Slide, item.SlideId, item.Deleted, item.Edited).ShouldBe((id, false, seeded.Slide, id, false, false));
        var round = item.Rounds.ShouldHaveSingleItem().Round;
        (round.Id, round.Number, round.Type, round.Question, round.Open, round.Answered)
            .ShouldBe((run.ToString(), 0, "quiz", "On-call basics: what did you learn?", false, 4));
        Quizzed(item).Places.Select(p => (p.Place, p.Name)).ShouldBe([(1, "Mei"), (2, "Arun"), (3, "Ploy")]);
        Quizzed(item).Places.Select(p => p.Points).ShouldAllBe(points => points > 0);
        var questions = Quizzed(item).Questions;
        questions.Select(q => (q.Number, q.Question, q.Answered))
            .ShouldBe([(1, "Who is paged first?", 4), (2, "A page can wait until morning.", 1)]);
        questions[0].Options.Select(o => (o.Text, o.Count)).ShouldBe([("The primary", 3), ("The manager", 1), ("Everyone", 0)]);
        questions[1].Options.Select(o => (o.Text, o.Count)).ShouldBe([("True", 0), ("False", 1)]);
    }

    [Test]
    public async Task Raw_WhenAQuizWasPlayed_ShouldNotSayWhichOptionWasRight()
    {
        var seeded = await SeedQuizAsync();
        await PlayedByFourAsync(seeded);
        var items = await ReadAsync(seeded);

        var json = JsonSerializer.Serialize(items, Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions);

        json.ShouldContain("Mei");
        json.ShouldContain("Arun");
        json.ShouldContain("Ploy");
        json.ShouldNotContain("Somsak");
        json.ShouldNotContain("guest-");
        var answers = JsonDocument.Parse(json).RootElement[0].GetProperty("rounds")[0].GetProperty("round").GetProperty("answers");
        Names(answers).ShouldBe(["kind", "places", "questions"]);
        Names(answers.GetProperty("places")[0]).ShouldBe(["place", "name", "points"]);
        foreach (var question in answers.GetProperty("questions").EnumerateArray())
        {
            Names(question).ShouldBe(["number", "question", "options", "answered"]);
            question.GetProperty("options").EnumerateArray().ShouldAllBe(option => Names(option).SequenceEqual(new[] { "text", "count" }));
        }
    }

    [Test]
    public async Task Talk_WhenAQuizWasPlayedTwice_ShouldGiveTheLastRun()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-1", "Mei");
        var first = await RunAsync(seeded);
        await PlayAsync(first, 1, ("guest-1", 0, 1000));
        var again = await RunAsync(seeded, number: 2);
        await PlayAsync(again, 1, ("guest-1", 1, 1000));

        var round = (await ReadAsync(seeded)).Single().Rounds.Single().Round;

        round.Id.ShouldBe(again.Id.ToString());
        round.Open.ShouldBeTrue();
    }

    [Test]
    public async Task Talk_WhenTheFirstQuestionIsStillOpen_ShouldGiveNothing()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-1", "Mei");
        var run = await RunAsync(seeded);
        var round = await Quiz.OpenAsync(run, 1);
        await Quiz.AnswerAsync(round.Id, "guest-1", 0, 1000);

        (await ReadAsync(seeded)).ShouldBeEmpty();
    }

    [Test]
    public async Task Talk_WhenNobodyWasRight_ShouldGiveTheQuestionsAndNoPlaces()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-1", "Mei");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-1", 2, 1000));

        var item = (await ReadAsync(seeded)).Single();

        Quizzed(item).Places.ShouldBeEmpty();
        Quizzed(item).Questions.ShouldHaveSingleItem().Answered.ShouldBe(1);
    }

    [Test]
    public async Task Talk_WhenTwoPlayersTie_ShouldGiveThePlacesTheResultsPageGives()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-1", "Mei");
        await PlayerAsync(seeded, "guest-2", "Arun");
        await PlayerAsync(seeded, "guest-3", "Ploy");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-1", 0, 1000), ("guest-2", 0, 1000), ("guest-3", 0, 9000));

        var places = Quizzed((await ReadAsync(seeded)).Single()).Places;
        var page = People(await RunResultsAsync(seeded, run));

        places.Select(p => p.Place).ShouldBe([1, 1, 3]);
        places.Select(p => (p.Name, p.Place, p.Points)).ShouldBe(page.Take(3).Select(p => (p.Name, p.Place, p.Points)));
    }

    [Test]
    public async Task Talk_WhenFewerThanThreeScored_ShouldGiveThePlacesTheResultsPageGives()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-1", "Mei");
        await PlayerAsync(seeded, "guest-2", "Arun");
        await PlayerAsync(seeded, "guest-3", "Ploy");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-1", 0, 1000), ("guest-2", 2, 1000), ("guest-3", 2, 2000));

        var places = Quizzed((await ReadAsync(seeded)).Single()).Places;
        var page = People(await RunResultsAsync(seeded, run));

        places.Count(p => p.Points > 0).ShouldBe(1);
        places.Select(p => (p.Name, p.Place, p.Points)).ShouldBe(page.Take(3).Select(p => (p.Name, p.Place, p.Points)));
    }

    [Test]
    public async Task Talk_WhenTheQuizSlideWasDeleted_ShouldStillGiveIt()
    {
        var seeded = await SeedQuizAsync();
        await PlayedByFourAsync(seeded);
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            var (isError, _) = await agent.CallToolAsync("delete_slide", new { deck = seeded.DeckId, slide = seeded.Slide });
            isError.ShouldBeFalse();
        }

        var item = (await ReadAsync(seeded)).Single();

        (item.Slide, item.SlideId, item.Deleted).ShouldBe((null, null, true));
        Quizzed(item).Places.Count.ShouldBe(3);
    }

    [Test]
    public async Task Talk_WhenAQuizSlideWasAddedDuringTheRead_ShouldLeaveItOutUntilTheNextRead()
    {
        var seeded = await SeedQuizAsync();
        await PlayedByFourAsync(seeded);

        var during = await ReadAsync(seeded, slides: all => all.Where(slide => slide.Id != seeded.SlideId));
        var next = await ReadAsync(seeded);

        during.ShouldBeEmpty();
        next.ShouldHaveSingleItem().Id.ShouldBe(seeded.SlideId.ToString());
    }

    [Test]
    public async Task Talk_WhenItHasMoreQuizzes_ShouldTakeTheSameQueriesForEach()
    {
        var seeded = await SeedQuizAsync();
        await PlayedByFourAsync(seeded);
        var one = await QueriesAsync(seeded, quizzes: 1);
        await AnotherQuizAsync(seeded);
        var two = await QueriesAsync(seeded, quizzes: 2);
        await AnotherQuizAsync(seeded);
        var three = await QueriesAsync(seeded, quizzes: 3);

        (two - one).ShouldBeGreaterThan(0);
        (three - two).ShouldBe(two - one);
    }

    // Mei is right twice over, Arun and Ploy are right once and slower, and Somsak is wrong. Returns the run.
    private async Task<Guid> PlayedByFourAsync(SeededPoll seeded)
    {
        await PlayerAsync(seeded, "guest-1", "Mei");
        await PlayerAsync(seeded, "guest-2", "Arun");
        await PlayerAsync(seeded, "guest-3", "Ploy");
        await PlayerAsync(seeded, "guest-4", "Somsak");
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-1", 0, 1000), ("guest-2", 0, 5000), ("guest-3", 0, 9000), ("guest-4", 1, 1000));
        await PlayAsync(run, 2, ("guest-1", 1, 1000));
        return run.Id;
    }

    private async Task AnotherQuizAsync(SeededPoll seeded)
    {
        int number;
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            number = (await DeckSeed.AddSlideAsync(agent, seeded.DeckId, "poll", """{"question":"Q?","options":["A","B"]}""")).GetProperty("slide").GetInt32();
        }
        Guid slideId;
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var slides = await scope.ServiceProvider.GetRequiredService<ResultSlides>().ReadAsync(seeded.DeckId);
            slideId = slides.Single(s => s.Number == number).Id;
        }
        await Quiz.QuizAsync(slideId);
        var run = await RunAsync(seeded with { SlideId = slideId });
        await PlayAsync(run, 1, ("guest-1", 0, 1000));
    }

    // The app's own background work queries too, whenever the clock has moved, so only the commands of this call's own
    // flow count: the flag is set in it and nowhere else.
    private async Task<int> QueriesAsync(SeededPoll seeded, int quizzes)
    {
        var mine = new AsyncLocal<bool>();
        var count = 0;
        Commands.Before = _ =>
        {
            if (mine.Value)
            {
                Interlocked.Increment(ref count);
            }
            return Task.CompletedTask;
        };
        var items = await ReadAsync(seeded, counting: () => mine.Value = true);
        Commands.Before = null;
        items.Count.ShouldBe(quizzes);
        return count;
    }

    private static RoundAnswers.Quiz Quizzed(ResultItem item) => item.Rounds.Single().Round.Answers.ShouldBeOfType<RoundAnswers.Quiz>();

    private static IReadOnlyList<string> Names(JsonElement element) => [.. element.EnumerateObject().Select(p => p.Name)];

    // counting is called once the talk is read, so only the source's own queries follow it.
    private async Task<IReadOnlyList<ResultItem>> ReadAsync(
        SeededPoll seeded,
        bool live = true,
        Action? counting = null,
        Func<IEnumerable<ResultSlide>, IEnumerable<ResultSlide>>? slides = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var all = await services.GetRequiredService<ResultSlides>().ReadAsync(seeded.DeckId);
        var talk = new ResultTalk(seeded.DeckId, seeded.SessionId, live, [.. slides?.Invoke(all) ?? all], new Dictionary<Guid, PollAnswersForm>());
        var source = services.GetRequiredService<IQuizTalkResults>();
        counting?.Invoke();
        return await source.ReadAsync(talk, 5, CancellationToken.None);
    }
}
