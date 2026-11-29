using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Look;

// chrome.captions on PUT /api/decks/{id}/look (L3): off by default, a plain boolean that merges with the other chrome
// overrides, answered the same to a cookie and to a device bearer, and named in the activity summary.
[TestFixture]
[CancelAfter(30000)]
public class CaptionsLookTests : ApiTestFixture
{
    private DeviceSessionRowSeed Seed => new(Factory.Services);

    [Test]
    public async Task ChangeLook_WhenCaptionsTrue_ShouldStoreAndExposeCaptions()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        (await PlayCaptionsAsync(deck)).ShouldBeFalse();

        var on = await PutAsync(Client, deck, """{ "chrome": { "captions": true } }""");
        var kept = await PutAsync(Client, deck, """{ "chrome": { "tracker": false } }""");
        var play = await PlayCaptionsAsync(deck);
        var off = await PutAsync(Client, deck, """{ "chrome": { "captions": false } }""");

        on.GetProperty("look").GetProperty("captions").GetBoolean().ShouldBeTrue();
        on.GetProperty("look").GetProperty("chromeOverrides").GetProperty("captions").GetBoolean().ShouldBeTrue();
        kept.GetProperty("look").GetProperty("captions").GetBoolean().ShouldBeTrue();
        kept.GetProperty("look").GetProperty("chromeOverrides").GetProperty("tracker").GetBoolean().ShouldBeFalse();
        play.ShouldBeTrue();
        off.GetProperty("look").GetProperty("captions").GetBoolean().ShouldBeFalse();
        (await PlayCaptionsAsync(deck)).ShouldBeFalse();
    }

    [Test]
    public async Task ChangeLook_WhenBearerSetsCaptions_ShouldAnswerLikeCookie()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var (_, secret) = await Seed.CreateAsync(TestUser.Sam);
        using var bearer = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        bearer.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);

        var byBearer = await PutAsync(bearer, deck, """{ "chrome": { "captions": true } }""");
        var byCookie = await PutAsync(Client, deck, """{ "chrome": { "captions": true } }""");

        byBearer.GetProperty("look").GetProperty("captions").GetBoolean().ShouldBeTrue();
        byBearer.GetProperty("look").GetProperty("captions").GetBoolean().ShouldBe(byCookie.GetProperty("look").GetProperty("captions").GetBoolean());
    }

    [TestCase("null")]
    [TestCase("\"yes\"")]
    [TestCase("1")]
    public async Task ChangeLook_WhenCaptionsNotABoolean_ShouldReturn400(string value)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        using var response = await Client.PutAsync($"/api/decks/{deck}/look", new StringContent($$"""{ "chrome": { "captions": {{value}} } }""", Encoding.UTF8, "application/json"));

        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"chrome.captions: must be true or false"}""");
    }

    [Test]
    public async Task Summarise_WhenOnlyCaptionsChanged_ShouldWriteCaptionsClause()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        await PutAsync(Client, deck, """{ "chrome": { "captions": true } }""");

        (await DeckSeed.ActivityAsync(Client, deck))[0].GetProperty("summary").GetString().ShouldBe("changed the captions to on");
    }

    private static async Task<JsonElement> PutAsync(HttpClient client, string deck, string body)
    {
        using var response = await client.PutAsync($"/api/decks/{deck}/look", new StringContent(body, Encoding.UTF8, "application/json"));
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.OK, text);
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    private async Task<bool> PlayCaptionsAsync(string deck)
        => (await Client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}")).GetProperty("look").GetProperty("captions").GetBoolean();
}
