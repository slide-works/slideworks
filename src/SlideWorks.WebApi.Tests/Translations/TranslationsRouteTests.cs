using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Translations;

// SW-886 K7: GET and PUT /api/decks/{id}/translations, for a person who can edit the deck. Someone who can only view it
// gets 404 "Deck not found", the same as for a deck they can't see at all (D8).
[TestFixture]
[CancelAfter(60000)]
public class TranslationsRouteTests : ApiTestFixture
{
    [Test]
    public async Task Get_WhenTheCallerCannotEdit_ShouldReturn404()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "link");
        using var alex = ClientFor(TestUser.Alex);

        var response = await alex.GetAsync($"/api/decks/{deck}/translations");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("Deck not found");
    }

    [Test]
    public async Task Get_WhenAnEditorAsks_ShouldMatchTheScreenShape()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        var response = await Client.GetAsync($"/api/decks/{deck}/translations");

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), "translations.json", new JsonShapeOptions());
    }

    [Test]
    public async Task Put_WhenTheCallerCannotEdit_ShouldReturn404()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await SharingApi.PutOkAsync(Client, deck, "link");
        using var alex = ClientFor(TestUser.Alex);

        var response = await alex.PutAsJsonAsync($"/api/decks/{deck}/translations", new { enabled = true });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("Deck not found");
    }
}
