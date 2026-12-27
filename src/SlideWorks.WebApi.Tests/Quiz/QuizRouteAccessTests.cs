using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.RateLimits;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// Who may call the quiz's routes (C7, C8), over the app's own services: the presenter's rule is the poll's, and a guest's
// name routes make the poll's checks.
[TestFixture]
public class QuizRouteAccessTests : PollTestFixture
{
    private static readonly object _at = new { run = "3a8f5c1e-9b2d-4e7a-a6c4-0d1f8b2e5a93", question = 1 };

    // Every request comes from the same address, so each test gets a new window of the join-code limit.
    [SetUp]
    public void NewWindow() => Clock.Advance(TimeSpan.FromMinutes(2));

    [Test]
    public async Task Start_WhenTheCallerCannotPresent_ShouldBeForbidden()
    {
        var seeded = await SeedPollAsync();
        await new QuizRowSeed(Factory.Services).QuizAsync(seeded.SlideId);
        await SharingApi.PutOkAsync(Client, seeded.DeckId, "link");
        using var alex = ClientFor(TestUser.Alex);

        var response = await alex.PostAsJsonAsync($"/api/decks/{seeded.DeckId}/quiz/{seeded.Slide}/start", _at);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Start_WhenTheCallerCannotView_ShouldBeNotFound()
    {
        var seeded = await SeedPollAsync();
        await new QuizRowSeed(Factory.Services).QuizAsync(seeded.SlideId);
        using var alex = ClientFor(TestUser.Alex);

        var response = await alex.PostAsJsonAsync($"/api/decks/{seeded.DeckId}/quiz/{seeded.Slide}/start", _at);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCaseSource(nameof(PresenterRoutes))]
    public async Task Route_WhenTheCallerCannotPresent_ShouldBeForbidden(string method, string route)
    {
        var seeded = await SeedPollAsync();
        await new QuizRowSeed(Factory.Services).QuizAsync(seeded.SlideId);
        await SharingApi.PutOkAsync(Client, seeded.DeckId, "link");

        var response = await AsAlexAsync(seeded, method, route);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [TestCaseSource(nameof(PresenterRoutes))]
    public async Task Route_WhenTheCallerCannotView_ShouldBeNotFound(string method, string route)
    {
        var seeded = await SeedPollAsync();
        await new QuizRowSeed(Factory.Services).QuizAsync(seeded.SlideId);

        var response = await AsAlexAsync(seeded, method, route);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // A known code whose deck isn't live is no miss, so asking past the limit still answers no_session.
    [Test]
    public async Task Name_WhenTheDeckIsNotLive_ShouldNotCountAsAMiss()
    {
        var seeded = await SeedPollAsync();
        (await Client.DeleteAsync($"/api/decks/{seeded.DeckId}/live")).EnsureSuccessStatusCode();
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var statuses = new List<HttpStatusCode>();

        for (var i = 0; i <= JoinLookupLimiter.MAX_MISSES; i++)
        {
            statuses.Add((await CallAsync(guest, seeded.Code, "suggestion")).StatusCode);
        }

        statuses.Count.ShouldBe(JoinLookupLimiter.MAX_MISSES + 1);
        statuses.ShouldAllBe(status => status == HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Start_WhenTheSlideIsNotAQuiz_ShouldBeNotFound()
    {
        var seeded = await SeedPollAsync();

        var response = await Client.PostAsJsonAsync($"/api/decks/{seeded.DeckId}/quiz/{seeded.Slide}/start", _at);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorAsync(response)).ShouldNotBeNullOrEmpty();
    }

    [TestCase("name")]
    [TestCase("suggestion")]
    public async Task Name_WhenThereIsNoSeat_ShouldBeNoSession(string route)
    {
        var seeded = await SeedPollAsync();
        await using var guest = await GuestClient.ConnectAsync(Factory);

        var response = await CallAsync(guest, seeded.Code, route);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorAsync(response)).ShouldBe("no_session");
    }

    [TestCase("name")]
    [TestCase("suggestion")]
    public async Task Name_WhenThereIsNoCookie_ShouldBeNoGuest(string route)
    {
        var seeded = await SeedPollAsync();
        await using var guest = await GuestClient.ConnectAsync(Factory, noCookie: true);

        var response = await CallAsync(guest, seeded.Code, route);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(response)).ShouldBe("no_guest");
    }

    private static IEnumerable<TestCaseData> PresenterRoutes()
        => new[] { "start", "close", "time", "answer", "replay", "again", "players/abc/rename" }
            .Select(route => new TestCaseData("POST", route))
            .Append(new TestCaseData("GET", "players"));

    private async Task<HttpResponseMessage> AsAlexAsync(SeededPoll seeded, string method, string route)
    {
        using var alex = ClientFor(TestUser.Alex);
        var url = $"/api/decks/{seeded.DeckId}/quiz/{seeded.Slide}/{route}";
        return method == "GET"
            ? await alex.GetAsync(url)
            : await alex.PostAsJsonAsync(url, new { run = "3a8f5c1e-9b2d-4e7a-a6c4-0d1f8b2e5a93", question = 1, seconds = 10 });
    }

    private static Task<HttpResponseMessage> CallAsync(GuestClient guest, string code, string route)
        => route == "name"
            ? guest.PutPathAsync($"/api/join/{code}/quiz/name", new { name = "Ploy" })
            : guest.GetPathAsync($"/th/api/join/{code}/quiz/suggestion");

    private static async Task<string?> ErrorAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString();
}
