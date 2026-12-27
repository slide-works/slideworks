using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// The quiz's routes over FakeQuizRounds and FakeQuizPlayers: what reaches each seam and what comes back on the wire.
[TestFixture]
public class QuizRoutesTests : PollTestFixture
{
    private const int SLIDE = 4;

    private FakeQuizRounds Rounds => Factory.Services.GetRequiredService<FakeQuizRounds>();

    private FakeQuizPlayers Players => Factory.Services.GetRequiredService<FakeQuizPlayers>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeQuizRounds.AddTo(services);
        FakeQuizPlayers.AddTo(services);
    }

    [SetUp]
    public void NewWindow() => Clock.Advance(TimeSpan.FromMinutes(2));

    [TearDown]
    public void AcceptAgain() => Rounds.RefuseWith(null);

    [TestCase("start", "action", "Start")]
    [TestCase("close", "action", "Close")]
    [TestCase("time", "time", "AddTime")]
    [TestCase("answer", "action", "ShowAnswer")]
    [TestCase("replay", "action", "Replay")]
    [TestCase("again", "again", "Again")]
    public async Task Action_WhenAccepted_ShouldReachTheSeamWithItsBody(string route, string sample, string call)
    {
        var deck = await DeckAsync();
        var body = Example("quiz-actions.json").GetProperty(sample);

        var response = await Client.PostAsJsonAsync($"/api/decks/{deck}/quiz/{SLIDE}/{route}", body);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response)).GetProperty("slide").GetInt32().ShouldBe(SLIDE);
        Rounds.CallsFor(deck).ShouldBe([$"{call} {SLIDE}"]);
        JsonSerializer.Serialize(Rounds.Bodies[^1], Rounds.Bodies[^1].GetType(), JsonSerializerOptions.Web)
            .ShouldBe(JsonSerializer.Serialize(body));
    }

    [Test]
    public async Task Action_WhenRefused_ShouldBeAConflictWithTheCode()
    {
        var deck = await DeckAsync();
        Rounds.RefuseWith("wrong_phase");

        var response = await Client.PostAsJsonAsync($"/api/decks/{deck}/quiz/{SLIDE}/close", new { run = "x", question = 1 });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyAsync(response)).GetProperty("error").GetString().ShouldBe("wrong_phase");
    }

    [Test]
    public async Task Close_WhenThereIsNoViewToGive_ShouldBeNotFound()
    {
        var deck = await DeckAsync();
        Rounds.CloseWithoutView(deck, SLIDE);

        var response = await Client.PostAsJsonAsync($"/api/decks/{deck}/quiz/{SLIDE}/close", new { run = "x", question = 1 });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        Rounds.CallsFor(deck).ShouldBe([$"Close {SLIDE}"]);
    }

    [Test]
    public async Task Players_WhenListed_ShouldMatchTheSample()
    {
        var deck = await DeckAsync();
        var sample = Example("quiz-actions.json").GetProperty("players");
        Players.SetList(deck, SLIDE, sample.Deserialize<QuizPlayerList>(JsonSerializerOptions.Web)!);

        var response = await Client.GetAsync($"/api/decks/{deck}/quiz/{SLIDE}/players");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response)).GetRawText().ShouldBe(JsonSerializer.Serialize(sample));
    }

    [Test]
    public async Task Rename_WhenAccepted_ShouldReturnTheControlView()
    {
        var deck = await DeckAsync();
        Players.SetView(deck, SLIDE, View());

        var response = await Client.PostAsync($"/api/decks/{deck}/quiz/{SLIDE}/players/abc/rename", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Players.CallsFor(deck).ShouldBe([$"Rename {SLIDE} abc"]);
    }

    [TestCase("players")]
    [TestCase("players/abc/rename")]
    public async Task Players_WhenTheCallerCannotPresent_ShouldReachNoSeam(string route)
    {
        var deck = await DeckAsync();
        await SharingApi.PutOkAsync(Client, deck, "link");
        using var alex = ClientFor(TestUser.Alex);
        var url = $"/api/decks/{deck}/quiz/{SLIDE}/{route}";

        var response = route == "players" ? await alex.GetAsync(url) : await alex.PostAsync(url, null);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        Players.CallsFor(deck).ShouldBeEmpty();
    }

    [TestCase("name", false)]
    [TestCase("nameTaken", true)]
    public async Task Name_WhenTheSeamAnswers_ShouldMatchTheSample(string sample, bool taken)
    {
        var seeded = await SeedPollAsync();
        await using var guest = await SeatedAsync(seeded);
        Players.Answer(guest.GuestId, () => taken ? new QuizNameResult.Taken("Ploy 2") : new QuizNameResult.Accepted("Ploy"));

        var response = await guest.PutPathAsync($"/api/join/{seeded.Code}/quiz/name", Example("quiz-actions.json").GetProperty("nameRequest"));

        response.StatusCode.ShouldBe(taken ? HttpStatusCode.Conflict : HttpStatusCode.OK);
        (await BodyAsync(response)).GetRawText().ShouldBe(JsonSerializer.Serialize(Example("quiz-actions.json").GetProperty(sample)));
        Players.CallsFor(guest.GuestId).ShouldBe(["SetName Ploy"]);
    }

    [Test]
    public async Task Name_WhenTheSeamRefuses_ShouldGiveItsCode()
    {
        var seeded = await SeedPollAsync();
        await using var guest = await SeatedAsync(seeded);
        Players.Answer(guest.GuestId, () => throw new BadRequestException("name_refused"));

        var response = await guest.PutPathAsync($"/api/join/{seeded.Code}/quiz/name", new { name = "Ploy" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await BodyAsync(response)).GetProperty("error").GetString().ShouldBe("name_refused");
    }

    [Test]
    public async Task Suggestion_WhenSeated_ShouldMatchTheSample()
    {
        var seeded = await SeedPollAsync();
        await using var guest = await SeatedAsync(seeded);

        var response = await guest.GetPathAsync($"/api/join/{seeded.Code}/quiz/suggestion");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response)).GetRawText().ShouldBe(JsonSerializer.Serialize(Example("quiz-actions.json").GetProperty("suggestion")));
    }

    [Test]
    public async Task Name_WhenTheDeckIsNotLive_ShouldBeNoSessionAndReachNoSeam()
    {
        var seeded = await SeedPollAsync();
        await using var guest = await SeatedAsync(seeded);
        (await Client.DeleteAsync($"/api/decks/{seeded.DeckId}/live")).EnsureSuccessStatusCode();

        var response = await guest.PutPathAsync($"/api/join/{seeded.Code}/quiz/name", new { name = "Ploy" });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await BodyAsync(response)).GetProperty("error").GetString().ShouldBe("no_session");
        Players.CallsFor(guest.GuestId).ShouldBeEmpty();
    }

    // A guest that has joined the live session, as the join page does.
    private async Task<GuestClient> SeatedAsync(SeededPoll seeded)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", seeded.Code);
        return guest;
    }

    private async Task<string> DeckAsync()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        Rounds.Set(deck, SLIDE, View());
        return deck;
    }

    private static PollControlView View() => new(1, SLIDE, null, 1, PollPhase.Draft, PollSettings.Default, "", [], 0, 0, [], false, false, false, []);

    private static JsonElement Example(string file)
        => JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();
}
