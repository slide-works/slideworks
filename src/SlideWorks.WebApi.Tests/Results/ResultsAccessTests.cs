using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// Who may read a talk's results (SW-12 K1), on every route, and what the routes say to a bad request (K5). The decks are
// Sam's and live; each test shares its own with new people.
[TestFixture]
public class ResultsAccessTests : PollTestFixture
{
    private const string FORBIDDEN = "Only people who can present this deck can see its results";
    private const string NO_DECK = "Deck not found";
    private static readonly string[] _routes = ["list", "talk", "answers"];
    private readonly FakeTalkAnswers _answers = new();

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config())
    {
        [SharingLimits.NEW_PER_HOUR_KEY] = "1000",
        [SharingLimits.NEW_PER_DAY_KEY] = "1000",
    };

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.AddSingleton<ITalkAnswers>(_answers);

    [TestCaseSource(nameof(Refused))]
    public async Task Results_WhenCallerMayNotPresent_ShouldBeRefused(string caller, string route, HttpStatusCode status, string error)
    {
        var seeded = await SeedPollAsync();
        var person = await CallerAsync(caller, seeded.DeckId);

        using var response = await GetAsync(person, Url(seeded, route));

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(status, body);
        body.ShouldContain(error);
        _answers.AskedOf(seeded.DeckId).ShouldBeEmpty();
    }

    [TestCaseSource(nameof(Allowed))]
    public async Task Results_WhenCallerMayPresent_ShouldAnswer(string caller, string route)
    {
        var seeded = await SeedPollAsync();
        var person = await CallerAsync(caller, seeded.DeckId);

        using var response = await GetAsync(person, Url(seeded, route));

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        _answers.AskedOf(seeded.DeckId).Count.ShouldBe(route == "answers" ? 1 : 0);
        var member = route == "list" ? "list" : route;
        var file = await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "talk-results.json"));
        var sample = JsonDocument.Parse(file).RootElement.GetProperty(member);
        JsonShape.AssertMatches(JsonDocument.Parse(body).RootElement, sample, member, SampleOptions(member));
    }

    [Test]
    public async Task Results_WhenTheCallerIsAGuest_ShouldBeRefused()
    {
        var seeded = await SeedPollAsync();
        await using var guest = await GuestClient.ConnectAsync(Factory);

        var statuses = new List<HttpStatusCode>();
        foreach (var route in _routes)
        {
            using var response = await guest.GetPathAsync(Url(seeded, route));
            statuses.Add(response.StatusCode);
        }

        statuses.ShouldBe([HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized]);
    }

    [Test]
    public async Task Talk_WhenItIsAnotherDecks_ShouldBeNotFound()
    {
        var theirs = await SeedPollAsync();
        var mine = await SeedPollAsync();

        using var own = await Client.GetAsync($"/api/decks/{mine.DeckId}/results/{mine.SessionId}");
        using var other = await Client.GetAsync($"/api/decks/{mine.DeckId}/results/{theirs.SessionId}");

        own.StatusCode.ShouldBe(HttpStatusCode.OK);
        other.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await other.Content.ReadAsStringAsync()).ShouldContain("Talk not found");
    }

    [TestCase("", 0)]
    [TestCase("?after=7", 7)]
    public async Task Answers_WhenAfterIsGiven_ShouldPageFromIt(string query, int after)
    {
        var seeded = await SeedPollAsync();

        using var response = await Client.GetAsync(Url(seeded, "answers") + query);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        _answers.AskedOf(seeded.DeckId).ShouldBe([(after, 100)]);
    }

    [Test]
    public async Task Answers_WhenAfterIsNegative_ShouldSayWhy()
    {
        var seeded = await SeedPollAsync();
        var reader = await CallerAsync("named read", seeded.DeckId);

        using var owner = await Client.GetAsync(Url(seeded, "answers") + "?after=-1");
        using var refused = await GetAsync(reader, Url(seeded, "answers") + "?after=-1");
        using var word = await Client.GetAsync(Url(seeded, "answers") + "?after=x");

        owner.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await owner.Content.ReadAsStringAsync()).ShouldContain("after: must be 0 or more");
        refused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await refused.Content.ReadAsStringAsync()).ShouldContain(FORBIDDEN);
        word.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        _answers.AskedOf(seeded.DeckId).ShouldBeEmpty();
    }

    private static IEnumerable<TestCaseData> Refused()
    {
        (string Caller, HttpStatusCode Status, string Error)[] rows =
        [
            ("named read", HttpStatusCode.Forbidden, FORBIDDEN),
            ("team read", HttpStatusCode.Forbidden, FORBIDDEN),
            ("parent read", HttpStatusCode.Forbidden, FORBIDDEN),
            ("link", HttpStatusCode.Forbidden, FORBIDDEN),
            ("stranger", HttpStatusCode.NotFound, NO_DECK),
            ("private named write", HttpStatusCode.NotFound, NO_DECK),
            ("deleted deck", HttpStatusCode.NotFound, NO_DECK),
            ("pending", HttpStatusCode.Forbidden, "pending_approval"),
            ("anonymous", HttpStatusCode.Unauthorized, ""),
        ];
        return rows.SelectMany(row => _routes.Select(route => new TestCaseData(row.Caller, route, row.Status, row.Error)));
    }

    private static IEnumerable<TestCaseData> Allowed()
    {
        string[] callers = ["owner", "parent owner", "named write", "team write", "parent write", "parent team write"];
        return callers.SelectMany(caller => _routes.Select(route => new TestCaseData(caller, route)));
    }

    private static JsonShapeOptions SampleOptions(string member) => new()
    {
        NullablePaths = [.. ScreenShapes.TalkResults.NullablePaths
            .Where(p => p.StartsWith(member + ".", StringComparison.Ordinal))
            .Select(p => p[(member.Length + 1)..])],
    };

    private static string Url(SeededPoll seeded, string route) => route switch
    {
        "list" => $"/api/decks/{seeded.DeckId}/results",
        "talk" => $"/api/decks/{seeded.DeckId}/results/{seeded.SessionId}",
        _ => $"/api/decks/{seeded.DeckId}/results/rounds/{seeded.SlideId}/answers",
    };

    private async Task<HttpResponseMessage> GetAsync(TestUser person, string url)
    {
        using var client = ClientFor(person);
        return await client.GetAsync(url);
    }

    // Shares the deck as the row of K1 says and gives the person who then asks.
    private async Task<TestUser> CallerAsync(string caller, string deck)
    {
        var person = caller switch
        {
            "owner" or "deleted deck" => TestUser.Sam,
            "pending" => TestUser.NewPending(),
            "anonymous" => TestUser.Anonymous,
            _ => TestUser.NewApproved(),
        };
        switch (caller)
        {
            case "named read":
                await ShareAsync(Client, deck, "named", (person, "read"));
                break;
            case "named write":
                await ShareAsync(Client, deck, "named", (person, "write"));
                break;
            case "private named write":
                await ShareAsync(Client, deck, "named", (person, "write"));
                await ShareAsync(Client, deck, "private");
                break;
            case "team read":
                await TeamAsync(deck, person, DeckViewerAccess.Read);
                break;
            case "team write":
                await TeamAsync(deck, person, DeckViewerAccess.Write);
                break;
            case "link" or "pending":
                await ShareAsync(Client, deck, "link");
                break;
            case "deleted deck":
                // A live deck can't be deleted, so the talk ends first.
                (await Client.DeleteAsync($"/api/decks/{deck}/live")).EnsureSuccessStatusCode();
                await using (var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam))
                {
                    var (isError, _) = await agent.CallToolAsync("delete_deck", new { deck, confirmed = true });
                    isError.ShouldBeFalse();
                }
                break;
            case "parent owner":
                await InsideAsync(deck, person);
                break;
            case "parent read":
                await ShareAsync(Client, await ParentOfAsync(deck), "named", (person, "read"));
                break;
            case "parent write":
                await ShareAsync(Client, await ParentOfAsync(deck), "named", (person, "write"));
                break;
            case "parent team write":
                await TeamAsync(await ParentOfAsync(deck), person, DeckViewerAccess.Write);
                break;
        }
        return person;
    }

    private async Task<string> ParentOfAsync(string deck)
    {
        var parent = await SharingApi.CreateDeckAsync(Client);
        await FamilySeed.PutInsideAsync(Factory, deck, parent);
        return parent;
    }

    private async Task InsideAsync(string deck, TestUser parentOwner)
    {
        using var client = ClientFor(parentOwner);
        var parent = await SharingApi.CreateDeckAsync(client);
        await FamilySeed.PutInsideAsync(Factory, deck, parent);
    }

    private async Task TeamAsync(string deck, TestUser member, DeckViewerAccess access)
    {
        await ShareAsync(Client, deck, "named");
        await TeamSeed.DeckGrantAsync(Factory, deck, await TeamSeed.GroupAsync(Factory, "Payments", member.Email), access);
    }

    private static async Task ShareAsync(HttpClient owner, string deck, string level, params (TestUser Person, string Access)[] people)
    {
        using var response = await SharingApi.PutAsync(owner, deck, new { level, people = people.Select(p => new { email = p.Person.Email, access = p.Access }).ToArray() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }
}
