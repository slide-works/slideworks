using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.Wheels;

// POST /api/decks/{id}/wheels/{key}/spin (SW-623 C6): the player's spin with no talk running. Queued picks are places among
// the entries still on.
[TestFixture]
[CancelAfter(60000)]
public class WheelSpinRouteTests : ApiTestFixture
{
    private const string FOUR = """{"headline":"Who's next?","entries":["Ben","Noor","Ploy","Mateo"]}""";

    private const string TWO_BENS = """{"headline":"Who's next?","entries":["Ben","Noor","Ben","Mateo"]}""";

    private static readonly object Fresh = Body();

    private readonly FixedWheelDraw _draw = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddSingleton<IWheelDraw>(_draw);

    [Test]
    public async Task Spin_WhenTheCallerCanPresent_ShouldAnswerASpunWheel()
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        _draw.Queue(1);

        var wheel = await SpinAsync(deck, key, Body(before: ["Ploy"], last: new { index = 2, name = "Ploy" }));

        wheel.GetProperty("key").GetString().ShouldBe(key);
        wheel.GetProperty("last").GetProperty("name").GetString().ShouldBe("Noor");
        var spin = wheel.GetProperty("spin");
        spin.GetProperty("id").GetInt64().ShouldBe(Clock.GetUtcNow().ToUnixTimeMilliseconds());
        var clock = spin.GetProperty("clock");
        (clock.GetProperty("closesAt").GetInt64() - clock.GetProperty("now").GetInt64()).ShouldBe(WheelRules.SPIN_MS);
        JsonShape.AssertMatches(wheel, Sample("spinning"), "wheel.json spinning");
    }

    // The owner of the parent and a person named with write access present too.
    [Test]
    public async Task Spin_WhenTheCallerPresentsThroughSharingOrTheParent_ShouldAnswerASpunWheel()
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        await ShareAsync(deck, "named", TestUser.Alex, "write");
        var parent = await SharingApi.CreateDeckAsync(Client);
        await ShareAsync(parent, "named", TestUser.Mira, "write");
        await FamilySeed.PutInsideAsync(Factory, deck, parent);

        foreach (var user in new[] { TestUser.Alex, TestUser.Mira })
        {
            _draw.Queue(0);
            using var client = ClientFor(user);
            using var response = await PostAsync(client, deck, key, Fresh);
            response.StatusCode.ShouldBe(HttpStatusCode.OK, user.Name);
        }
    }

    [Test]
    public async Task Spin_WhenTheCallerMayNotPresent_ShouldBeRefused()
    {
        var (unshared, unsharedKey) = await WheelDeckAsync(FOUR);
        var (viewable, viewableKey) = await WheelDeckAsync(FOUR);
        await ShareAsync(viewable, "named", TestUser.Alex, "read");
        var (linked, linkedKey) = await WheelDeckAsync(FOUR);
        await SharingApi.PutOkAsync(Client, linked, "link");
        var (hidden, hiddenKey) = await WheelDeckAsync(FOUR);
        await ShareAsync(hidden, "private", TestUser.Alex, "write");
        var pending = TestUser.NewPending();
        var (waiting, waitingKey) = await WheelDeckAsync(FOUR);
        await ShareAsync(waiting, "named", pending, "write");
        using var alex = ClientFor(TestUser.Alex);
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var pat = ClientFor(pending);

        (await StatusAsync(alex, unshared, unsharedKey)).ShouldBe(HttpStatusCode.NotFound);
        (await StatusAsync(alex, hidden, hiddenKey)).ShouldBe(HttpStatusCode.NotFound);
        (await StatusAsync(alex, viewable, viewableKey)).ShouldBe(HttpStatusCode.Forbidden);
        (await StatusAsync(alex, linked, linkedKey)).ShouldBe(HttpStatusCode.Forbidden);
        (await StatusAsync(anonymous, linked, linkedKey)).ShouldBe(HttpStatusCode.Unauthorized);
        (await StatusAsync(pat, waiting, waitingKey)).ShouldBe(HttpStatusCode.Forbidden);
    }

    [TestCase(null, new[] { 2 }, TestName = "Spin_WhenTheLastPickIsGiven_ShouldTakeItOffFirst")]
    [TestCase("keep", new int[0], TestName = "Spin_WhenTheSlideSaysKeep_ShouldLeaveTheLastPickOn")]
    public async Task Spin_WhenTheLastPickIsGiven(string? after, int[] expectedOff)
    {
        var slots = after is null ? FOUR : FOUR.Replace("\"entries\"", $"\"after\":\"{after}\",\"entries\"");
        var (deck, key) = await WheelDeckAsync(slots);
        _draw.Queue(0);

        var wheel = await SpinAsync(deck, key, Body(last: new { index = 2, name = "Ploy" }));

        Ints(wheel, "off").ShouldBe(expectedOff);
        Ints(wheel, "picked").ShouldBe(expectedOff);
        wheel.GetProperty("on").GetInt32().ShouldBe(4 - expectedOff.Length);
        wheel.GetProperty("stays").GetBoolean().ShouldBe(after == "keep");
        Before(wheel).ShouldBe(["Ploy"]);
    }

    [Test]
    public async Task Spin_WhenOneIsLeft_ShouldAnswerItUnspun()
    {
        var (deck, key) = await WheelDeckAsync(FOUR);

        var wheel = await SpinAsync(deck, key, Body(off: [0, 2, 3], picked: [0], before: ["Ben"]));

        wheel.GetProperty("on").GetInt32().ShouldBe(1);
        wheel.GetProperty("canSpin").GetBoolean().ShouldBeFalse();
        Ints(wheel, "off").ShouldBe([0, 2, 3]);
        Ints(wheel, "picked").ShouldBe([0]);
        Before(wheel).ShouldBe(["Ben"]);
        wheel.TryGetProperty("spin", out _).ShouldBeFalse();
        wheel.TryGetProperty("last", out _).ShouldBeFalse();
    }

    // The second Ben is picked, and stays the one picked however often the page sends the answer back.
    [Test]
    public async Task Spin_WhenTheAnswerIsSentBackThreeTimes_ShouldKeepWhoWasPicked()
    {
        var (deck, key) = await WheelDeckAsync(TWO_BENS);
        _draw.Queue(2, 0, 0);

        var first = await SpinAsync(deck, key, Fresh);
        var second = await SpinAsync(deck, key, SentBack(first));
        var third = await SpinAsync(deck, key, SentBack(second));

        first.GetProperty("last").GetProperty("index").GetInt32().ShouldBe(2);
        Ints(second, "off").ShouldBe([2]);
        second.GetProperty("last").GetProperty("index").GetInt32().ShouldBe(0);
        Ints(third, "off").ShouldBe([0, 2]);
        Ints(third, "picked").ShouldBe([0, 2]);
        third.GetProperty("last").GetProperty("index").GetInt32().ShouldBe(1);
        Before(third).ShouldBe(["Ben", "Ben"]);
    }

    [Test]
    public async Task Spin_WhenTheBodyIsWrongAboutTheList_ShouldDropWhatIsWrong()
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        _draw.Queue(0);

        var wheel = await SpinAsync(deck, key, Body(
            off: [-1, 3, 3, 4, 99, 1],
            picked: [3, 3, 0, 99],
            last: new { index = 1, name = "Noor" },
            before: ["a", "b", "c", "d", "e", "f"]));

        // Noor was both off and the last pick: the spin takes it off once.
        Ints(wheel, "off").ShouldBe([1, 3]);
        Ints(wheel, "picked").ShouldBe([1, 3]);
        wheel.GetProperty("on").GetInt32().ShouldBe(2);
        Before(wheel).ShouldBe(["Noor", "a", "b", "c"]);
    }

    [TestCase("off")]
    [TestCase("picked")]
    public async Task Spin_WhenAListHasMoreThan5000Indexes_ShouldBe400(string list)
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        var most = Enumerable.Repeat(3, 5000).ToArray();
        var tooMany = Enumerable.Repeat(3, 5001).ToArray();
        _draw.Queue(0);

        var taken = await SpinAsync(deck, key, list == "off" ? Body(off: most) : Body(picked: most));
        using var refused = await PostAsync(Client, deck, key, list == "off" ? Body(off: tooMany) : Body(picked: tooMany));

        taken.TryGetProperty("spin", out _).ShouldBeTrue();
        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused)).ShouldBe("off and picked hold 5,000 indexes at most");
    }

    // Who may not call learns that first, whatever the body holds.
    [Test]
    public async Task Spin_WhenTheCallerMayNotPresentAndTheBodyIsWrong_ShouldSayTheyMayNot()
    {
        var (unshared, unsharedKey) = await WheelDeckAsync(FOUR);
        var (viewable, viewableKey) = await WheelDeckAsync(FOUR);
        await ShareAsync(viewable, "named", TestUser.Alex, "read");
        var body = Body(off: Enumerable.Repeat(3, 5001).ToArray(), before: [null!]);
        using var alex = ClientFor(TestUser.Alex);

        using var unseen = await PostAsync(alex, unshared, unsharedKey, body);
        using var viewed = await PostAsync(alex, viewable, viewableKey, body);

        unseen.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        viewed.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    // An entry is 40 characters at most, as a reader counts them, so 40 emoji are a name and 41 letters are not.
    [Test]
    public async Task Spin_WhenANameBeforeIsAsLongAsAnEntry_ShouldKeepIt()
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        var longest = string.Concat(Enumerable.Repeat("\U0001F389", 40));
        _draw.Queue(0);

        var wheel = await SpinAsync(deck, key, Body(before: [longest]));

        Before(wheel).ShouldBe([longest]);
    }

    private static IEnumerable<TestCaseData> NotEntries()
    {
        yield return new TestCaseData(new object?[] { null }).SetArgDisplayNames("null");
        yield return new TestCaseData(new string('a', 41)).SetArgDisplayNames("41 letters");
        // One character to a reader, however many marks are piled on it.
        yield return new TestCaseData("a" + new string('\u0301', 1000)).SetArgDisplayNames("a pile of marks");
    }

    [TestCaseSource(nameof(NotEntries))]
    public async Task Spin_WhenANameBeforeCanBeNoEntry_ShouldBe400(string? name)
    {
        var (deck, key) = await WheelDeckAsync(FOUR);

        using var refused = await PostAsync(Client, deck, key, Body(before: ["Ben", name!]));

        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused)).ShouldBe("Every name in before must be text no longer than an entry");
    }

    [TestCase("""{"picked":[],"last":null,"before":[]}""", TestName = "Spin_WhenOffIsMissing_ShouldBe400")]
    [TestCase("""{"off":[],"picked":null,"last":null,"before":[]}""", TestName = "Spin_WhenPickedIsNull_ShouldBe400")]
    [TestCase("""{"off":[],"picked":[],"last":null}""", TestName = "Spin_WhenBeforeIsMissing_ShouldBe400")]
    public async Task Spin_WhenAListIsMissingOrNull(string json)
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        using var body = new StringContent(json, Encoding.UTF8, "application/json");

        using var response = await Client.PostAsync($"/api/decks/{deck}/wheels/{key}/spin", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Spin_WhenTheDeckIsInTheBin_ShouldBe404()
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}")
        {
            Content = JsonContent.Create(new { confirmed = true }),
        };
        using var deleted = await Client.SendAsync(request);
        deleted.IsSuccessStatusCode.ShouldBeTrue(await deleted.Content.ReadAsStringAsync());

        (await NotFoundAsync(deck, key)).ShouldBe((HttpStatusCode.NotFound, "Deck not found"));
    }

    [Test]
    public async Task Spin_WhenTheSlideIsNotAWheel_ShouldBe404()
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        var (other, otherKey) = await WheelDeckAsync(FOUR);
        var notAWheel = (await SlideAsync(deck, 1)).Id.ToString("N");
        (HttpStatusCode, string?) gone = (HttpStatusCode.NotFound, "That wheel is no longer in this deck");

        (await NotFoundAsync(deck, notAWheel)).ShouldBe(gone);
        (await NotFoundAsync(deck, otherKey)).ShouldBe(gone);
        (await NotFoundAsync(deck, key.ToUpperInvariant())).ShouldBe(gone);
        (await NotFoundAsync(deck, Guid.NewGuid().ToString("N"))).ShouldBe(gone);
        (await NotFoundAsync(deck, "nothing")).ShouldBe(gone);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var slide = await db.Slides.SingleAsync(s => s.DeckId == other && s.DeletedAt == null && s.Position == 0);
            slide.DeletedAt = Clock.GetUtcNow();
            await db.SaveChangesAsync();
        }
        (await NotFoundAsync(other, otherKey)).ShouldBe(gone);
    }

    [Test]
    public async Task Spin_WhenAPresentationOfTheDeckIsRunning_ShouldChangeNothingOfIt()
    {
        var (deck, key) = await WheelDeckAsync(FOUR);
        await using var presenter = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        await presenter.Connection.InvokeAsync("JoinDeck", deck);
        await presenter.JoinAsync(deck, "client-1");
        await presenter.UpdateAsync(deck, slide: 2, step: 0);
        var before = (await presenter.JoinAsync(deck, "client-1")).GetProperty("state");
        await ToldDeckChangedAsync(deck, presenter);
        presenter.Received().ShouldNotBeEmpty();
        _draw.Queue(0);

        await SpinAsync(deck, key, Fresh);
        await ToldDeckChangedAsync(deck, presenter);

        presenter.Received().ShouldBeEmpty();
        var after = (await presenter.JoinAsync(deck, "client-1")).GetProperty("state");
        // The join is a change of its own, and the only one since the last.
        after.GetProperty("seq").GetInt64().ShouldBe(before.GetProperty("seq").GetInt64() + 1);
        after.GetProperty("slide").GetInt32().ShouldBe(2);
        after.TryGetProperty("wheel", out _).ShouldBeFalse();
    }

    // A deck event after which every state sent before it has been received.
    private async Task ToldDeckChangedAsync(string deck, PresentationStates presenter)
    {
        await Factory.Services.GetRequiredService<IDeckEvents>().PublishAsync(new DeckChanged(deck));
        await presenter.NextEventAsync();
    }

    private static object Body(int[]? off = null, int[]? picked = null, object? last = null, string[]? before = null)
        => new { off = off ?? [], picked = picked ?? [], last, before = before ?? [] };

    // The body a page makes of an answer.
    private static object SentBack(JsonElement wheel)
        => Body(Ints(wheel, "off"), Ints(wheel, "picked"), wheel.GetProperty("last"), Before(wheel));

    private static int[] Ints(JsonElement wheel, string name)
        => [.. wheel.GetProperty(name).EnumerateArray().Select(item => item.GetInt32())];

    private static string[] Before(JsonElement wheel)
        => [.. wheel.GetProperty("before").EnumerateArray().Select(item => item.GetString()!)];

    private static JsonElement Sample(string name)
    {
        var path = Path.Combine(JsonShape.ScreensDirectory(), "wheel.json");
        return JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(path)).GetProperty(name);
    }

    private static Task<HttpResponseMessage> PostAsync(HttpClient client, string deck, string key, object body)
        => client.PostAsJsonAsync($"/api/decks/{deck}/wheels/{key}/spin", body);

    private async Task<JsonElement> SpinAsync(string deck, string key, object body)
    {
        using var response = await PostAsync(Client, deck, key, body);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    // No pick is queued, so a spin that got through would fail as a 500.
    private static async Task<HttpStatusCode> StatusAsync(HttpClient client, string deck, string key)
    {
        using var response = await PostAsync(client, deck, key, Fresh);
        return response.StatusCode;
    }

    private static async Task<string?> ErrorAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString();

    private async Task<(HttpStatusCode Status, string? Error)> NotFoundAsync(string deck, string key)
    {
        using var response = await PostAsync(Client, deck, key, Fresh);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return (response.StatusCode, body.GetProperty("error").GetString());
    }

    private async Task ShareAsync(string deck, string level, TestUser user, string access)
    {
        using var response = await SharingApi.PutAsync(Client, deck, new { level, people = new[] { new { email = user.Email, access } } });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task<Slide> SlideAsync(string deck, int position)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Slides.AsNoTracking().SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == position);
    }

    // Sam's deck, with slide 1 made a wheel of these slots on its row, and that wheel's key.
    private async Task<(string Deck, string Key)> WheelDeckAsync(string slots)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == 0);
        slide.Layout = "wheel";
        slide.SlotsJson = slots;
        slide.Steps = 1;
        await db.SaveChangesAsync();
        return (deck, slide.Id.ToString("N"));
    }
}
