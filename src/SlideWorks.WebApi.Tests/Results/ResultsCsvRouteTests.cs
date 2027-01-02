using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The download of a talk's results (SW-12 K1, K6, K7), over a fake composer. The decks are Sam's and live; each test
// shares its own with new people.
[TestFixture]
public class ResultsCsvRouteTests : PollTestFixture
{
    private const string FORBIDDEN = "Only people who can present this deck can see its results";
    private const string NO_DECK = "Deck not found";
    private const string RUNNING = "The talk is still running. Download its answers after it ends.";
    private readonly FakeResults _results = new();
    private readonly RecordingTalkReads _reads = new();

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config())
    {
        [SharingLimits.NEW_PER_HOUR_KEY] = "1000",
        [SharingLimits.NEW_PER_DAY_KEY] = "1000",
    };

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.AddSingleton<ITalkResults>(_results).AddSingleton<ITalkReads>(_reads);

    [Test]
    public async Task Csv_WhenTheTalkIsRunning_ShouldBeRefused()
    {
        var seeded = await SeedPollAsync();
        var talk = _results.Add(seeded.SessionId, Clock.GetUtcNow(), ended: false);

        using var running = await Client.GetAsync(Url(seeded));
        var markedWhileRunning = _reads.Of(seeded.SessionId);
        _results.Add(seeded.SessionId, talk.StartedAt, ended: true);
        using var over = await Client.GetAsync(Url(seeded));

        running.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await running.Content.ReadAsStringAsync()).ShouldContain(RUNNING);
        running.Content.Headers.ContentDisposition.ShouldBeNull();
        markedWhileRunning.ShouldBe(0);
        over.StatusCode.ShouldBe(HttpStatusCode.OK);
        _reads.Of(seeded.SessionId).ShouldBe(1);
    }

    [Test]
    public async Task Csv_WhenDownloaded_ShouldBeNamedByDeckAndDay()
    {
        var seeded = await SeedPollAsync();
        var started = Clock.GetUtcNow();
        _results.Add(seeded.SessionId, started, ended: true);

        using var response = await Client.GetAsync(Url(seeded));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.ToString().ShouldBe("text/csv; charset=utf-8");
        response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        var disposition = response.Content.Headers.ContentDisposition.ShouldNotBeNull();
        disposition.DispositionType.ShouldBe("attachment");
        disposition.FileName!.Trim('"').ShouldBe($"{await SlugAsync(seeded.DeckId)}-{Day(started.UtcDateTime)}.csv");
        var bytes = await response.Content.ReadAsByteArrayAsync();
        bytes[..3].ShouldBe([0xEF, 0xBB, 0xBF]);
        Encoding.UTF8.GetString(bytes[3..]).ShouldStartWith("slide,type,question,round,answer,count,value\r\n");
        _results.AskedOf(seeded.SessionId).ShouldBe([(seeded.DeckId, int.MaxValue)]);
    }

    [Test]
    public async Task Csv_WhenTheViewersDayIsAnother_ShouldBeNamedByTheirs()
    {
        var owner = TestUser.NewApproved();
        using var client = ClientFor(owner);
        var deck = await SharingApi.CreateDeckAsync(client);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await db.Users.SingleAsync(u => u.Email == owner.Email);
            user.TimeZone = "Asia/Bangkok";
            await db.SaveChangesAsync();
        }
        // Late in the day in UTC is the next day in Bangkok.
        var started = new DateTimeOffset(Clock.GetUtcNow().UtcDateTime.Date.AddHours(23), TimeSpan.Zero);
        var talk = Guid.NewGuid();
        _results.Add(talk, started, ended: true);

        using var response = await client.GetAsync($"/api/decks/{deck}/results/{talk}/csv");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentDisposition!.FileName!.Trim('"').ShouldEndWith($"-{Day(started.UtcDateTime.AddDays(1))}.csv");
    }

    [TestCaseSource(nameof(Refused))]
    public async Task Csv_WhenCallerMayNotPresent_ShouldBeRefused(string caller, HttpStatusCode status, string error)
    {
        var seeded = await SeedPollAsync();
        _results.Add(seeded.SessionId, Clock.GetUtcNow(), ended: true);
        var person = await CallerAsync(caller, seeded.DeckId);
        using var client = ClientFor(person);

        using var response = await client.GetAsync(Url(seeded));

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(status, body);
        body.ShouldContain(error);
        _results.AskedOf(seeded.SessionId).ShouldBeEmpty();
        _reads.Of(seeded.SessionId).ShouldBe(0);
    }

    [TestCase("owner")]
    [TestCase("parent owner")]
    [TestCase("named write")]
    [TestCase("team write")]
    [TestCase("parent write")]
    [TestCase("parent team write")]
    public async Task Csv_WhenCallerMayPresent_ShouldDownload(string caller)
    {
        var seeded = await SeedPollAsync();
        _results.Add(seeded.SessionId, Clock.GetUtcNow(), ended: true);
        var person = await CallerAsync(caller, seeded.DeckId);
        using var client = ClientFor(person);

        using var response = await client.GetAsync(Url(seeded));

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        _reads.Of(seeded.SessionId).ShouldBe(1);
    }

    [Test]
    public async Task Csv_WhenTheCallerIsAGuest_ShouldBeRefused()
    {
        var seeded = await SeedPollAsync();
        _results.Add(seeded.SessionId, Clock.GetUtcNow(), ended: true);
        await using var guest = await GuestClient.ConnectAsync(Factory);

        using var response = await guest.GetPathAsync(Url(seeded));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        _results.AskedOf(seeded.SessionId).ShouldBeEmpty();
    }

    [Test]
    public async Task Csv_WhenTheTalkIsNotTheDecks_ShouldBeNotFound()
    {
        var seeded = await SeedPollAsync();

        using var response = await Client.GetAsync(Url(seeded));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).ShouldContain("Talk not found");
        _reads.Of(seeded.SessionId).ShouldBe(0);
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
        return rows.Select(row => new TestCaseData(row.Caller, row.Status, row.Error));
    }

    private static string Url(SeededPoll seeded) => $"/api/decks/{seeded.DeckId}/results/{seeded.SessionId}/csv";

    private static string Day(DateTime day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private async Task<string> SlugAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Decks.Where(d => d.Id == deck).Select(d => d.Slug).SingleAsync();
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
                await ShareAsync(deck, "named", (person, "read"));
                break;
            case "named write":
                await ShareAsync(deck, "named", (person, "write"));
                break;
            case "private named write":
                await ShareAsync(deck, "named", (person, "write"));
                await ShareAsync(deck, "private");
                break;
            case "team read":
                await TeamAsync(deck, person, DeckViewerAccess.Read);
                break;
            case "team write":
                await TeamAsync(deck, person, DeckViewerAccess.Write);
                break;
            case "link" or "pending":
                await ShareAsync(deck, "link");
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
                using (var client = ClientFor(person))
                {
                    await FamilySeed.PutInsideAsync(Factory, deck, await SharingApi.CreateDeckAsync(client));
                }
                break;
            case "parent read":
                await ShareAsync(await ParentOfAsync(deck), "named", (person, "read"));
                break;
            case "parent write":
                await ShareAsync(await ParentOfAsync(deck), "named", (person, "write"));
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

    private async Task TeamAsync(string deck, TestUser member, DeckViewerAccess access)
    {
        await ShareAsync(deck, "named");
        await TeamSeed.DeckGrantAsync(Factory, deck, await TeamSeed.GroupAsync(Factory, "Payments", member.Email), access);
    }

    private async Task ShareAsync(string deck, string level, params (TestUser Person, string Access)[] people)
    {
        using var response = await SharingApi.PutAsync(Client, deck, new { level, people = people.Select(p => new { email = p.Person.Email, access = p.Access }).ToArray() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    // Gives the talks a test made, with a quiz question in each, and records what was asked for.
    private sealed class FakeResults : ITalkResults
    {
        private readonly ConcurrentDictionary<Guid, TalkResults> _talks = new();
        private readonly ConcurrentQueue<(Guid Talk, string Deck, int First)> _asked = new();

        public TalkResults Add(Guid talk, DateTimeOffset started, bool ended)
        {
            var quiz = new RoundAnswers.Quiz([new(1, "Mei", 900)], [new(1, "Which?", [new("This", 1)], 1)]);
            var question = new TalkQuestion("q", false, 1, null, false, false, [new("r", 1, "quiz", "Quiz", false, 1, quiz)]);
            return _talks[talk] = new TalkResults(talk.ToString(), started, ended ? started.AddMinutes(30) : null, 1, [question]);
        }

        public IEnumerable<(string Deck, int First)> AskedOf(Guid talk) => _asked.Where(a => a.Talk == talk).Select(a => (a.Deck, a.First));

        public Task<TalkResults> ReadAsync(string deckId, Guid talk, int first, CancellationToken ct)
        {
            _asked.Enqueue((talk, deckId, first));
            return Task.FromResult(_talks.TryGetValue(talk, out var results) ? results : throw new NotFoundException("Talk not found"));
        }
    }
}
