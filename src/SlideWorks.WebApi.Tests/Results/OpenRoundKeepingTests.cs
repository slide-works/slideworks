using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

// Not ...Tests.Results: that namespace would hide the Results class that other tests here call.
namespace SlideWorks.WebApi.Tests.SessionResults;

// A word cloud's or open text's round keeps the question it opened with. Rounds open through the presenter's routes or by
// arriving on the slide, and no view shows the kept wording.
[TestFixture]
[CancelAfter(30000)]
public class OpenRoundKeepingTests : ApiTestFixture
{
    private const int SLIDE = 2;
    private const string QUESTION = "How do you feel?";
    private const string REWORDED = "How do you feel now?";

    [Test]
    public async Task Open_WhenAnOpenTextSlideOpens_ShouldStoreItsQuestion()
    {
        var live = await GoLiveAsync("open-text", QUESTION);

        await PostAsync(live.DeckId, "open");

        (await RoundsAsync(live.DeckId)).ShouldHaveSingleItem().Question.ShouldBe(QUESTION);
    }

    [Test]
    public async Task Open_WhenAWordCloudSlideOpens_ShouldStoreItsQuestion()
    {
        var live = await GoLiveAsync("word-cloud", QUESTION);

        await PostAsync(live.DeckId, "open");

        (await RoundsAsync(live.DeckId)).ShouldHaveSingleItem().Question.ShouldBe(QUESTION);
    }

    [TestCase("word-cloud")]
    [TestCase("open-text")]
    public async Task Arrive_WhenThePresenterMovesToTheSlide_ShouldStoreItsQuestion(string layout)
    {
        var live = await GoLiveAsync(layout, QUESTION);
        (await RoundsAsync(live.DeckId)).ShouldBeEmpty();

        await ArriveAsync(live.DeckId);

        (await RoundsAsync(live.DeckId)).ShouldHaveSingleItem().Question.ShouldBe(QUESTION);
    }

    [Test]
    public async Task Open_WhenTheQuestionHas120Characters_ShouldStoreAllOfIt()
    {
        var question = new string('q', 119) + "?";
        var live = await GoLiveAsync("word-cloud", question);

        await PostAsync(live.DeckId, "open");

        (await RoundsAsync(live.DeckId)).ShouldHaveSingleItem().Question.ShouldBe(question);
    }

    [Test]
    public async Task NewRound_WhenTheSlideWasReworded_ShouldStoreTheNewQuestion()
    {
        var live = await GoLiveAsync("word-cloud", QUESTION);
        await PostAsync(live.DeckId, "open");
        await PostAsync(live.DeckId, "close");
        await RewordAsync(live.DeckId, REWORDED);

        await PostAsync(live.DeckId, "new-round");

        var rounds = await RoundsAsync(live.DeckId);
        rounds.Select(round => (round.Number, round.Question)).ShouldBe([(1, QUESTION), (2, REWORDED)]);
    }

    [TestCase("word-cloud")]
    [TestCase("open-text")]
    public async Task Views_WhenARoundKeepsItsQuestion_ShouldReadAsBefore(string layout)
    {
        var live = await GoLiveAsync(layout, QUESTION);
        await PostAsync(live.DeckId, "open");
        await RewordAsync(live.DeckId, REWORDED);
        (await RoundsAsync(live.DeckId)).ShouldHaveSingleItem().Question.ShouldBe(QUESTION);

        var presenter = await PresenterViewAsync(live.DeckId);
        var guest = await GuestViewAsync(live.Code);
        await ForgetQuestionsAsync(live.DeckId);

        (await PresenterViewAsync(live.DeckId)).ShouldBe(presenter);
        (await GuestViewAsync(live.Code)).ShouldBe(guest);
        presenter.ShouldNotContain(QUESTION);
        guest.ShouldNotContain(QUESTION);
        guest.ShouldContain(REWORDED);
    }

    [Test]
    public async Task Views_WhenARoundIsFromBefore_ShouldReadWithNoQuestion()
    {
        var live = await GoLiveAsync("word-cloud", QUESTION);
        await PostAsync(live.DeckId, "open");
        await ForgetQuestionsAsync(live.DeckId);

        var presenter = await PresenterViewAsync(live.DeckId);
        var guest = await GuestViewAsync(live.Code);

        (await RoundsAsync(live.DeckId)).ShouldHaveSingleItem().Question.ShouldBeNull();
        using var presenterJson = JsonDocument.Parse(presenter);
        presenterJson.RootElement.GetProperty("phase").GetString().ShouldBe("open");
        guest.ShouldContain(QUESTION);
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Start_WhenAQuickPollOpensARound_ShouldStoreNoQuestion(string preset)
    {
        var live = await GoLiveAsync("word-cloud", QUESTION);

        using var response = await Client.PostAsJsonAsync($"/api/decks/{live.DeckId}/quick-polls", new { slide = 1, preset });

        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        (await RoundsAsync(live.DeckId)).ShouldHaveSingleItem().Question.ShouldBeNull();
    }

    // A deck whose slide 1 is a quote and slide 2 asks the question, taken live by its owner.
    private async Task<(string DeckId, string Code)> GoLiveAsync(string layout, string question)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deckId, "Small batches ship sooner");
        await DeckSeed.AddSlideAsync(agent, deckId, layout, JsonSerializer.Serialize(new { question }));
        using var response = await Client.PostAsync($"/api/decks/{deckId}/live", null);
        response.EnsureSuccessStatusCode();
        await using var scope = Factory.Services.CreateAsyncScope();
        var code = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.Where(d => d.Id == deckId).Select(d => d.JoinCode).SingleAsync();
        return (deckId, code);
    }

    private async Task PostAsync(string deckId, string action)
    {
        using var response = await Client.PostAsync($"/api/decks/{deckId}/slides/{SLIDE}/response/{action}", null);
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
    }

    // The deck's presentation moved to the asking slide: the change as the registry would announce it.
    private async Task ArriveAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var state = (await scope.ServiceProvider.GetRequiredService<IPresentations>().GetAsync(deckId))! with { Slide = SLIDE };
        await Factory.Services.GetServices<IPresentationObserver>().OfType<OpenResponseArrival>().Single().OnChangedAsync(state);
    }

    private async Task RewordAsync(string deckId, string question)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var revision = (await SlideCalls.SlidesAsync(agent, deckId))[SLIDE - 1].GetProperty("revision").GetInt64();
        await SlideCalls.OkAsync(agent, "update_slide", new { deck = deckId, slide = SLIDE, revision, slots = new { question } });
    }

    private Task<string> PresenterViewAsync(string deckId) => Client.GetStringAsync($"/api/decks/{deckId}/slides/{SLIDE}/response");

    private async Task<string> GuestViewAsync(string code)
    {
        using var anonymous = ClientFor(TestUser.Anonymous);
        return await anonymous.GetStringAsync($"/api/join/{code}/slides/{SLIDE}/response");
    }

    private async Task<List<OpenRound>> RoundsAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await (
            from round in db.OpenRounds.AsNoTracking()
            join response in db.OpenResponses on round.OpenResponseId equals response.Id
            where response.DeckId == deckId
            orderby round.Number
            select round).ToListAsync();
    }

    // Leaves the deck's rounds as rounds opened before questions were kept.
    private async Task ForgetQuestionsAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.OpenRounds
            .Where(round => db.OpenResponses.Any(response => response.Id == round.OpenResponseId && response.DeckId == deckId))
            .ExecuteUpdateAsync(set => set.SetProperty(round => round.Question, (string?)null));
    }
}
