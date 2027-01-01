using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.OpenResponses;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Join;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.OpenResponses;

// The SW-8 HTTP routes: a guest's GET and submits on a word-cloud or open-text slide, and the presenter's control view.
// A refused submit or control action writes nothing. A word-cloud submit is against a live round the guest has joined.
[TestFixture]
[CancelAfter(30000)]
public class OpenResponseRouteTests : JoinFixture
{
    private const string ROUND = "6e2f9a14-3c7b-4d58-a1e0-9b4c7d2f5a63";

    [Test]
    public async Task Get_WhenTheSlideIsAWordCloud_ShouldMatchTheContract()
    {
        var guest = GuestCookie.NewId();
        var cloud = await OpenJoinedWordCloudAsync(guest);
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/join/{CODE}/slides/1/response");
        request.Headers.Add("Cookie", $"{GuestCookie.NAME}={guest}");

        using var response = await anonymous.SendAsync(request);

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        using var sample = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "word-cloud.json")));
        JsonShape.AssertMatches(JsonDocument.Parse(body).RootElement, sample.RootElement.GetProperty("open"), "word-cloud.json");
        using var json = JsonDocument.Parse(body);
        json.RootElement.GetProperty("kind").GetString().ShouldBe("word-cloud");
        json.RootElement.GetProperty("phase").GetString().ShouldBe("open");
        json.RootElement.GetProperty("round").GetString().ShouldBe(cloud.Round);
        json.RootElement.GetProperty("number").GetInt32().ShouldBe(1);
        json.RootElement.GetProperty("revision").GetInt32().ShouldBe(cloud.Revision);
        json.RootElement.GetProperty("question").GetString().ShouldBe("How do you feel?");
        json.RootElement.GetProperty("revealed").GetBoolean().ShouldBeTrue();
        json.RootElement.GetProperty("guests").GetInt32().ShouldBe(0);
        json.RootElement.GetProperty("mineWords").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Words_WhenWellFormed_ShouldReturnTheStoredWords()
    {
        var guest = GuestCookie.NewId();
        var cloud = await OpenJoinedWordCloudAsync(guest);
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await anonymous.SendAsync(Words(guest, cloud.Round, cloud.Revision, "  Focused ", "Calm"));

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        using var sample = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "word-cloud.json")));
        JsonShape.AssertMatches(JsonDocument.Parse(body).RootElement, sample.RootElement.GetProperty("stored"), "word-cloud.json");
        body.ShouldBe("""{"words":["Focused","Calm"]}""");
    }

    [Test]
    public async Task Answer_WhenWellFormed_ShouldReturnTheStoredText()
    {
        var guest = GuestCookie.NewId();
        var opened = await OpenJoinedOpenTextAsync(guest);
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var request = new HttpRequestMessage(HttpMethod.Put, $"/api/join/{CODE}/slides/1/answer")
        {
            Content = JsonContent.Create(new { round = opened.Round, revision = opened.Revision, text = "A shared   definition of done " }),
        };
        request.Headers.Add("Cookie", $"{GuestCookie.NAME}={guest}");

        using var response = await anonymous.SendAsync(request);

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        using var sample = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "open-text.json")));
        JsonShape.AssertMatches(JsonDocument.Parse(body).RootElement, sample.RootElement.GetProperty("stored"), "open-text.json");
        body.ShouldBe("""{"text":"A shared definition of done"}""");
    }

    [Test]
    public async Task Words_WhenAWordIsProfane_ShouldRefuseAndLeaveTheRowCount()
    {
        var guest = GuestCookie.NewId();
        var cloud = await OpenJoinedWordCloudAsync(guest);
        using var anonymous = ClientFor(TestUser.Anonymous);
        var before = await EntryCountAsync();

        using var response = await anonymous.SendAsync(Words(guest, cloud.Round, cloud.Revision, "Calm", "Bollocks!"));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"profane"}""");
        (await EntryCountAsync()).ShouldBe(before);
    }

    [Test]
    public async Task Words_WhenThereAreTooManyWords_ShouldRefuseWithConflict()
    {
        var guest = GuestCookie.NewId();
        var cloud = await OpenJoinedWordCloudAsync(guest);
        using var anonymous = ClientFor(TestUser.Anonymous);
        var before = await EntryCountAsync();

        using var response = await anonymous.SendAsync(Words(guest, cloud.Round, cloud.Revision, "Calm", "Busy", "Focused", "Tired"));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"too_many_words"}""");
        (await EntryCountAsync()).ShouldBe(before);
    }

    [Test]
    public async Task Words_WhenThereIsNoSession_ShouldRefuse()
    {
        Sessions.Clear(CODE);
        using var anonymous = ClientFor(TestUser.Anonymous);
        var before = await EntryCountAsync();

        using var response = await anonymous.SendAsync(Words(GuestCookie.NewId(), ROUND, 9, "Calm"));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"no_session"}""");
        (await EntryCountAsync()).ShouldBe(before);
    }

    [Test]
    public async Task Words_WhenTheRevisionIsOld_ShouldStoreTheWords()
    {
        var guest = GuestCookie.NewId();
        var cloud = await OpenJoinedWordCloudAsync(guest);
        using var anonymous = ClientFor(TestUser.Anonymous);
        var before = await EntryCountAsync();

        using var response = await anonymous.SendAsync(Words(guest, cloud.Round, cloud.Revision - 1, "Calm"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        (await EntryCountAsync()).ShouldBe(before + 1);
    }

    [TestCase("words")]
    [TestCase("answer")]
    public async Task Send_WhenItNamesAnEarlierRoundOfASlideWithoutALimit_ShouldRefuseAsStaleAndWriteNothing(string route)
    {
        var guest = GuestCookie.NewId();
        var opened = route == "words" ? await OpenJoinedWordCloudAsync(guest) : await OpenJoinedOpenTextAsync(guest);
        var deckId = await DeckOfRoundAsync(opened.Round);
        using var sam = ClientFor(TestUser.Sam);
        (await sam.PostAsync($"/api/decks/{deckId}/slides/1/response/close", null)).EnsureSuccessStatusCode();
        (await sam.PostAsync($"/api/decks/{deckId}/slides/1/response/new-round", null)).EnsureSuccessStatusCode();
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var request = new HttpRequestMessage(HttpMethod.Put, $"/api/join/{CODE}/slides/1/{route}")
        {
            Content = JsonContent.Create(new { round = opened.Round, revision = opened.Revision, words = new[] { "Calm" }, text = "Calm" }),
        };
        request.Headers.Add("Cookie", $"{GuestCookie.NAME}={guest}");
        var before = await EntryCountAsync();

        using var response = await anonymous.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"stale"}""");
        (await EntryCountAsync()).ShouldBe(before);
    }

    [Test]
    public async Task Words_WhenTheGuestPassesTheLimit_ShouldRefuseWithTooManyAnswers()
    {
        var guest = GuestCookie.NewId();
        var other = GuestCookie.NewId();
        var cloud = await OpenJoinedWordCloudAsync(guest, other);
        using var anonymous = ClientFor(TestUser.Anonymous);
        var revision = cloud.Revision;
        for (var i = 0; i < 30; i++)
        {
            using var allowed = await anonymous.SendAsync(Words(guest, cloud.Round, revision, "Calm"));
            var allowedBody = await allowed.Content.ReadAsStringAsync();
            allowed.StatusCode.ShouldBe(HttpStatusCode.OK, allowedBody);
            revision++;
        }

        using var response = await anonymous.SendAsync(Words(guest, cloud.Round, revision, "Calm"));
        using var otherGuest = await anonymous.SendAsync(Words(other, cloud.Round, revision, "Calm"));

        response.StatusCode.ShouldBe((HttpStatusCode)429);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"too_many_answers"}""");
        otherGuest.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Get_WhenThePresenterReadsTheControlView_ShouldMatchTheContract()
    {
        using var sam = ClientFor(TestUser.Sam);
        var (deckId, round) = await OpenLiveWordCloudAsync(sam, ("guest-a", "Focused"), ("guest-b", "focused"), ("guest-c", "Calm"));

        using var response = await sam.GetAsync($"/api/decks/{deckId}/slides/1/response");

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        using var sample = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "open-response-control.json")));
        JsonShape.AssertMatches(JsonDocument.Parse(body).RootElement, sample.RootElement.GetProperty("wordCloud"), "open-response-control.json");
        body.ShouldBe($$"""{"kind":"word-cloud","phase":"open","round":"{{round}}","number":1,"revision":0,"results":"live","opens":"arrival","revealed":true,"guests":3,"entries":[{"number":1,"text":"Focused","count":2,"hidden":false},{"number":2,"text":"Calm","count":1,"hidden":false}]}""");
    }

    [Test]
    public async Task Hide_WhenTheNumberIsUnknown_ShouldReturnNoEntry()
    {
        using var sam = ClientFor(TestUser.Sam);
        var (deckId, _) = await OpenLiveWordCloudAsync(sam, ("guest-a", "Focused"));
        var before = await EntryCountAsync();

        using var response = await sam.PostAsync($"/api/decks/{deckId}/slides/1/response/entries/99/hide", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"no_entry"}""");
        (await EntryCountAsync()).ShouldBe(before);
        await using var scope = Factory.Services.CreateAsyncScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenEntries.CountAsync(e => e.HiddenAt != null)).ShouldBe(0);
    }

    // A deck whose slide 1 is a word cloud, taken live by Sam, with the sessions fake pointed at that real session, the
    // slide's round opened through the open route, and one row per guest and word written into it.
    private async Task<(string DeckId, string Round)> OpenLiveWordCloudAsync(HttpClient sam, params (string Guest, string Word)[] entries)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deckId, "word-cloud", """{"question":"How do you feel?"}""");
        using var live = await sam.PostAsync($"/api/decks/{deckId}/live", null);
        live.EnsureSuccessStatusCode();
        Sessions.Set(CODE, deckId, (await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sessionId").GetString(), AudiencePhase.Live);
        using var opened = await sam.PostAsync($"/api/decks/{deckId}/slides/1/response/open", null);
        opened.EnsureSuccessStatusCode();
        var round = (await opened.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("round").GetString()!;
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.OpenEntries.AddRange(entries.Select(entry => new OpenEntry
        {
            Id = Guid.NewGuid(),
            RoundId = Guid.Parse(round),
            GuestId = entry.Guest,
            Position = 0,
            Text = OpenTextRules.Collapse(entry.Word),
            TextKey = OpenTextRules.KeyOf(entry.Word),
        }));
        await db.SaveChangesAsync();
        return (deckId, round);
    }

    // A word-cloud on slide 1, taken live, its round opened, and each guest joined to that session.
    private async Task<JoinedCloud> OpenJoinedWordCloudAsync(params string[] guestIds)
    {
        using var sam = ClientFor(TestUser.Sam);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deckId, "word-cloud", """{"question":"How do you feel?"}""");
        using var live = await sam.PostAsync($"/api/decks/{deckId}/live", null);
        live.EnsureSuccessStatusCode();
        var sessionId = (await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sessionId").GetString()
            ?? throw new InvalidOperationException("Go live returned no session.");
        Sessions.Set(CODE, deckId, sessionId, AudiencePhase.Live);
        using var opened = await sam.PostAsync($"/api/decks/{deckId}/slides/1/response/open", null);
        opened.EnsureSuccessStatusCode();
        var view = await opened.Content.ReadFromJsonAsync<JsonElement>();
        var round = view.GetProperty("round").GetString() ?? throw new InvalidOperationException("Open returned no round.");
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = Clock.GetUtcNow();
        var session = Guid.Parse(sessionId);
        foreach (var guestId in guestIds)
        {
            db.AudienceJoins.Add(new AudienceJoin { SessionId = session, GuestId = guestId, JoinedAt = now });
        }

        await db.SaveChangesAsync();
        return new JoinedCloud(round, view.GetProperty("revision").GetInt32());
    }

    // An open-text slide on slide 1, taken live, its round opened, and each guest joined to that session.
    private async Task<JoinedCloud> OpenJoinedOpenTextAsync(params string[] guestIds)
    {
        using var sam = ClientFor(TestUser.Sam);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deckId, "open-text", """{"question":"What would help your team ship smaller changes?"}""");
        using var live = await sam.PostAsync($"/api/decks/{deckId}/live", null);
        live.EnsureSuccessStatusCode();
        var sessionId = (await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sessionId").GetString()
            ?? throw new InvalidOperationException("Go live returned no session.");
        Sessions.Set(CODE, deckId, sessionId, AudiencePhase.Live);
        using var opened = await sam.PostAsync($"/api/decks/{deckId}/slides/1/response/open", null);
        opened.EnsureSuccessStatusCode();
        var view = await opened.Content.ReadFromJsonAsync<JsonElement>();
        var round = view.GetProperty("round").GetString() ?? throw new InvalidOperationException("Open returned no round.");
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = Clock.GetUtcNow();
        var session = Guid.Parse(sessionId);
        foreach (var guestId in guestIds)
        {
            db.AudienceJoins.Add(new AudienceJoin { SessionId = session, GuestId = guestId, JoinedAt = now });
        }

        await db.SaveChangesAsync();
        return new JoinedCloud(round, view.GetProperty("revision").GetInt32());
    }

    private static HttpRequestMessage Words(string guestId, string round, int revision, params string[] words)
    {
        var request = new HttpRequestMessage(HttpMethod.Put, $"/api/join/{CODE}/slides/1/words")
        {
            Content = JsonContent.Create(new { round, revision, words }),
        };
        request.Headers.Add("Cookie", $"{GuestCookie.NAME}={guestId}");
        return request;
    }

    private async Task<string> DeckOfRoundAsync(string round)
    {
        var id = Guid.Parse(round);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await (
            from r in db.OpenRounds
            join response in db.OpenResponses on r.OpenResponseId equals response.Id
            where r.Id == id
            select response.DeckId).SingleAsync();
    }

    private async Task<int> EntryCountAsync()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenEntries.CountAsync();
    }

    private sealed record JoinedCloud(string Round, int Revision);
}
