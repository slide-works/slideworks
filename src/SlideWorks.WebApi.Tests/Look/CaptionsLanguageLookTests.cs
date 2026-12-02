using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Look;

// chrome.captionsLanguage on PUT /api/decks/{id}/look: the language the big screen shows the speaker's words in, read back as
// screenCaptions on the live view and the presenter view. Its choices are the deck's primary and translation languages while
// translations are on; null is the words as heard. Languages are compared joined with commas.
[TestFixture]
[CancelAfter(30000)]
public class CaptionsLanguageLookTests : ApiTestFixture
{
    [Test]
    public async Task ChangeLook_WhenCaptionsLanguageThai_ShouldShowItOnLiveAndPresenterViews()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await TranslateIntoAsync(deck, true, "th");

        await PutAsync(deck, """{ "chrome": { "captions": true, "captionsLanguage": "th" } }""");
        var live = await ScreenCaptionsAsync($"/api/decks/{deck}/live");
        var presenter = await ScreenCaptionsAsync($"/api/decks/{deck}/presenter");
        await PutAsync(deck, """{ "chrome": { "captionsLanguage": null } }""");
        var heard = await ScreenCaptionsAsync($"/api/decks/{deck}/live");

        live.ShouldBe(("th", "en,th"));
        presenter.ShouldBe(("th", "en,th"));
        heard.ShouldBe(((string?)null, "en,th"));
    }

    [Test]
    public async Task ChangeLook_WhenTranslationsOff_ShouldReadAsHeardWithNoChoices()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await TranslateIntoAsync(deck, false, "th");

        await PutAsync(deck, """{ "chrome": { "captionsLanguage": "th" } }""");

        (await ScreenCaptionsAsync($"/api/decks/{deck}/live")).ShouldBe(((string?)null, ""));
    }

    [TestCase("\"xx\"")]
    [TestCase("true")]
    [TestCase("1")]
    public async Task ChangeLook_WhenCaptionsLanguageNotSupported_ShouldReturn400(string value)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        using var response = await Client.PutAsync($"/api/decks/{deck}/look", new StringContent($$"""{ "chrome": { "captionsLanguage": {{value}} } }""", Encoding.UTF8, "application/json"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"chrome.captionsLanguage: must be a supported language code, such as 'th', or null for the words as heard"}""");
    }

    [Test]
    public async Task Summarise_WhenOnlyCaptionsLanguageChanged_ShouldNameTheLanguage()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        await PutAsync(deck, """{ "chrome": { "captionsLanguage": "th" } }""");

        (await DeckSeed.ActivityAsync(Client, deck))[0].GetProperty("summary").GetString().ShouldBe("changed the captions language to Thai");
    }

    private async Task TranslateIntoAsync(string deck, bool enabled, params string[] languages)
    {
        using var response = await Client.PutAsJsonAsync($"/api/decks/{deck}/translations", new { enabled, languages });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task PutAsync(string deck, string body)
    {
        using var response = await Client.PutAsync($"/api/decks/{deck}/look", new StringContent(body, Encoding.UTF8, "application/json"));
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task<(string? Language, string Languages)> ScreenCaptionsAsync(string url)
    {
        var screen = (await Client.GetFromJsonAsync<JsonElement>(url)).GetProperty("screenCaptions");
        var language = screen.GetProperty("language");
        return (language.ValueKind == JsonValueKind.Null ? null : language.GetString(),
            string.Join(",", screen.GetProperty("languages").EnumerateArray().Select(code => code.GetString())));
    }
}
