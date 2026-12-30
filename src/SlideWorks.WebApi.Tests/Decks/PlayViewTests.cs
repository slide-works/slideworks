using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// GET /api/play/{id} (K4, deck-play.json): the real response matches the contract example, slots are checked through the
// validator rather than the shape (they vary by layout), and notes never reach a viewer (D16).
[TestFixture]
public class PlayViewTests : ApiTestFixture
{
    private static readonly JsonShapeOptions PLAY_SHAPE = ScreenShapes.DeckPlay;

    [Test]
    public async Task Get_WhenOwner_ShouldMatchShapeAndOmitNotes()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent, "Ship smaller", DeckSeed.SAMPLE_PARTS, "Sam Rivera");
        var sample = DeckSeed.SampleSlides();
        var image = await ImageSeed.UploadAsync(agent, Factory, deck, ImageSeed.SamplePng());
        foreach (var slide in sample)
        {
            var part = slide.GetProperty("part");
            await DeckSeed.AddSlideAsync(
                agent,
                deck,
                slide.GetProperty("layout").GetString()!,
                slide.GetProperty("slots").GetRawText().Replace(DeckSeed.SAMPLE_IMAGE_ID, image, StringComparison.Ordinal),
                part.ValueKind == JsonValueKind.Null ? null : part.GetInt32(),
                notes: "SECRET-SPEAKER-NOTE");
        }

        var response = await Client.GetAsync($"/api/play/{deck}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadAsStringAsync();
        body.ShouldNotContain("SECRET-SPEAKER-NOTE");
        body.ShouldNotContain("\"notes\"");
        var play = JsonDocument.Parse(body).RootElement;
        JsonShape.AssertMatches(play, "deck-play.json", PLAY_SHAPE);
        play.GetProperty("id").GetString().ShouldBe(deck);
        play.GetProperty("slug").GetString().ShouldBe("ship-smaller");
        play.GetProperty("author").GetString().ShouldBe("Sam Rivera");
        var slides = play.GetProperty("slides").EnumerateArray().ToList();
        slides.Select(s => s.GetProperty("number").GetInt32()).ShouldBe(Enumerable.Range(1, sample.Count));
        slides.Select(s => s.GetProperty("layout").GetString()).ShouldBe(sample.Select(s => s.GetProperty("layout").GetString()));
        slides.Select(s => s.GetProperty("steps").GetInt32()).ShouldBe(sample.Select(s => s.GetProperty("steps").GetInt32()));
        foreach (var slide in slides)
        {
            SlideValidator.Validate(slide.GetProperty("layout").GetString()!, slide.GetProperty("slots")).Errors.ShouldBeEmpty();
        }
        slides.SelectMany(s => SlideValidator.Validate(s.GetProperty("layout").GetString()!, s.GetProperty("slots")).ImageIds).ShouldBe([image]);
        (await Client.GetAsync($"/api/images/{image}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Get_WhenNoAuthorAndNoSlides_ShouldStillMatchShape()
    {
        var created = await Client.PostAsJsonAsync("/api/decks", new { title = "Empty" });
        var deck = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString();

        var play = await Client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");

        play.GetProperty("author").ValueKind.ShouldBe(JsonValueKind.Null);
        play.GetProperty("slides").GetArrayLength().ShouldBe(0);
        JsonShape.AssertMatches(play, "deck-play.json", PLAY_SHAPE);
    }

    [Test]
    public async Task Get_WhenAnonymousAndPrivate_ShouldReturn404()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var alex = ClientFor(TestUser.Alex);

        var anonymousResponse = await anonymous.GetAsync($"/api/play/{deck}");
        var alexResponse = await alex.GetAsync($"/api/play/{deck}");

        anonymousResponse.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await anonymousResponse.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("Deck not found");
        alexResponse.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await alexResponse.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("Deck not found");
    }

    [Test]
    public async Task Get_WhenUnknown_ShouldReturn404()
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        var signedIn = await Client.GetAsync("/api/play/nOsUcHdEcK00");
        var signedOut = await anonymous.GetAsync("/api/play/nOsUcHdEcK00");

        signedIn.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await signedIn.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("Deck not found");
        signedOut.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await signedOut.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("Deck not found");
    }

    [Test]
    public async Task Get_WhenOwner_ShouldSayIsOwner()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        var play = await Client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");

        play.GetProperty("isOwner").GetBoolean().ShouldBeTrue();
        play.GetProperty("canComment").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenNamedViewer_ShouldNotSayIsOwner()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);

        var play = await alex.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");

        play.GetProperty("isOwner").GetBoolean().ShouldBeFalse();
        // SW-2070: a named viewer, read access by default, may still comment.
        play.GetProperty("canComment").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenAnonymousLinkViewer_ShouldNotSayIsOwner()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "link");
        using var anonymous = ClientFor(TestUser.Anonymous);

        var play = await anonymous.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");

        play.GetProperty("isOwner").GetBoolean().ShouldBeFalse();
        // SW-2070: a deck shared only by link, with no named entry, may not comment.
        play.GetProperty("canComment").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Get_WhenPendingNamedViewer_ShouldNotSayIsOwner()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var pendingUser = TestUser.NewPending();
        await SharingApi.PutOkAsync(Client, deck, "named", pendingUser.Email);
        using var pending = ClientFor(pendingUser);

        var play = await pending.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");

        play.GetProperty("isOwner").GetBoolean().ShouldBeFalse();
        // SW-2070: they may watch, but the feedback API refuses a person waiting for approval, so they may not comment.
        play.GetProperty("canComment").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Get_WhenOwner_ShouldNotSaySharedWithMe()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "link", TestUser.Alex.Email);

        (await SharedWithMeAsync(Client, deck)).ShouldBeFalse();
    }

    [Test]
    public async Task Get_WhenNamedViewer_ShouldSaySharedWithMe()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);

        (await SharedWithMeAsync(alex, deck)).ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenNamedOnALinkDeck_ShouldSaySharedWithMe()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "link", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);

        (await SharedWithMeAsync(alex, deck)).ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenPendingNamedViewer_ShouldSaySharedWithMe()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var pendingUser = TestUser.NewPending();
        await SharingApi.PutOkAsync(Client, deck, "named", pendingUser.Email);
        using var pending = ClientFor(pendingUser);

        (await SharedWithMeAsync(pending, deck)).ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenPersonCanEdit_ShouldSayIsOwnerAndNotSharedWithMe()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        (await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access = "write" } } })).EnsureSuccessStatusCode();
        using var alex = ClientFor(TestUser.Alex);

        var play = await alex.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");

        play.GetProperty("isOwner").GetBoolean().ShouldBeTrue();
        play.GetProperty("sharedWithMe").GetBoolean().ShouldBeFalse();
        // SW-2070: a named write viewer may comment.
        play.GetProperty("canComment").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenStrangerHasTheLink_ShouldNotSaySharedWithMe()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "link", TestUser.Alex.Email);
        using var mira = ClientFor(TestUser.Mira);

        (await SharedWithMeAsync(mira, deck)).ShouldBeFalse();
        // SW-2070: a stranger with only the link, not named on the deck, may not comment.
        (await mira.GetFromJsonAsync<JsonElement>($"/api/play/{deck}")).GetProperty("canComment").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Get_WhenSignedOut_ShouldNotSaySharedWithMe()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "link", TestUser.Alex.Email);
        using var anonymous = ClientFor(TestUser.Anonymous);

        (await SharedWithMeAsync(anonymous, deck)).ShouldBeFalse();
        (await anonymous.GetFromJsonAsync<JsonElement>($"/api/play/{deck}")).GetProperty("canComment").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Get_WhenANamedPersonsAgent_ShouldNotSaySharedWithMe()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "link", TestUser.Alex.Email);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        using var bearer = Factory.CreateClient();
        bearer.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", agent.Tokens.AccessToken);

        (await SharedWithMeAsync(bearer, deck)).ShouldBeFalse();
        // SW-2070: an agent actor may never comment, even acting for someone named on the deck.
        (await bearer.GetFromJsonAsync<JsonElement>($"/api/play/{deck}")).GetProperty("canComment").GetBoolean().ShouldBeFalse();
    }

    private static async Task<bool> SharedWithMeAsync(HttpClient client, string deck)
        => (await client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}")).GetProperty("sharedWithMe").GetBoolean();
}
