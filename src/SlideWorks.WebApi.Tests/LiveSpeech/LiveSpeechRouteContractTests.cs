using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// The live speech routes of L4 to L7: who may call them and the shape of what they answer, never the values, so the real
// services keep these green and add their own tests. Each body is checked against its sample in src/contracts/screens.
[TestFixture]
public class LiveSpeechRouteContractTests : ApiTestFixture
{
    private const string PAIRINGS = "/api/auth/device-sessions/pairings";

    private const string PAIR = "/api/auth/device-sessions/pair";

    private DeviceSessionRowSeed Seed => new(Factory.Services);

    [Test]
    public async Task GetSpeechModels_WhenSignedOut_ShouldAnswer401()
    {
        using var signedOut = ClientFor(TestUser.Anonymous);

        using var response = await signedOut.GetAsync("/api/speech/models");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task GetSpeechModels_WhenBearer_ShouldMatchManifestShape()
    {
        var (_, secret) = await Seed.CreateAsync(TestUser.NewApproved());
        using var phone = BearerClient(secret);

        using var response = await phone.GetAsync("/api/speech/models");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), "speech-models.json", ScreenShapes.SpeechModels);
    }

    [Test]
    public async Task GetAdminSpeech_WhenNotAdmin_ShouldAnswer403AdminsOnly()
    {
        using var sam = ClientFor(TestUser.Sam);

        using var response = await sam.GetAsync("/api/admin/speech");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("Admins only");
    }

    [Test]
    public async Task GetAdminSpeech_WhenAdmin_ShouldMatchAdminShape()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var response = await ada.GetAsync("/api/admin/speech");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), "admin-speech.json", ScreenShapes.AdminSpeech);
    }

    [Test]
    public async Task MintPairing_WhenCookie_ShouldMatchPairingShape()
    {
        using var response = await Client.PostAsJsonAsync(PAIRINGS, new { });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), "pairing.json", ScreenShapes.Pairing);
    }

    [Test]
    public async Task MintPairing_WhenBearer_ShouldRefuseCookieRequired()
    {
        var (_, secret) = await Seed.CreateAsync(TestUser.NewApproved());
        using var phone = BearerClient(secret);

        using var response = await phone.PostAsJsonAsync(PAIRINGS, new { });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("cookie_required");
    }

    [Test]
    public async Task MintPairing_WhenSignedOut_ShouldAnswer401()
    {
        using var signedOut = ClientFor(TestUser.Anonymous);

        using var response = await signedOut.PostAsJsonAsync(PAIRINGS, new { });

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Pair_WhenAnonymous_ShouldNotAnswer401()
    {
        using var signedOut = ClientFor(TestUser.Anonymous);

        using var response = await signedOut.PostAsJsonAsync(PAIR, new { code = "any-code", deviceName = "Phone" });

        response.StatusCode.ShouldNotBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Pair_WhenAnonymous_ShouldMatchExchangeShape()
    {
        using var signedOut = ClientFor(TestUser.Anonymous);

        using var response = await signedOut.PostAsJsonAsync(PAIR, new { code = "any-code", deviceName = "Phone" });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), "pair-exchange.json", ScreenShapes.PairExchange);
    }

    [Test]
    public async Task SpeakerView_WhenOwnerAsks_ShouldMatchTokenShape()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        using var response = await Client.PostAsync($"/api/decks/{deck}/speaker-view", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), "speaker-view-token.json", ScreenShapes.SpeakerViewToken);
    }

    [Test]
    public async Task SpeakerView_WhenSignedOut_ShouldAnswer401()
    {
        using var signedOut = ClientFor(TestUser.Anonymous);

        using var response = await signedOut.PostAsync("/api/decks/7Kq2xYp9LmQa/speaker-view", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    private HttpClient BearerClient(string secret)
    {
        var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return client;
    }
}
