using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// Nobody learns of a file they may not have (SW-569): viewers' views never name one, and a reader's library doesn't.
[TestFixture]
public class DeckFilePrivacyTests : DeckFileFixture
{
    private const string NAME = "secret-handout.pdf";

    [TestCase("play")]
    [TestCase("render")]
    [TestCase("print")]
    public async Task PlayView_WhenTheDeckHasFiles_ShouldNotNameThem(string view)
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, NAME, slides: [1], note: "a private note", toAudience: true);
        using var browser = ClientFor(view == "play" ? SignedInAs : TestUser.Anonymous);
        if (view != "play")
        {
            var tokens = Factory.Services.GetRequiredService<IRenderTokens>();
            browser.DefaultRequestHeaders.Add("X-Render-Token", tokens.Issue(deck, view == "print" ? RenderPurpose.Print : RenderPurpose.Preview));
        }

        using var response = await browser.GetAsync(view switch
        {
            "play" => $"/api/play/{deck}",
            "render" => $"/api/render/{deck}",
            _ => $"/api/render/{deck}/print",
        });
        var body = await response.Content.ReadAsStringAsync();

        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        // The view is this deck's, slides and all, so its silence about the file means something.
        body.ShouldContain("Why");
        body.ShouldNotContain(NAME);
        body.ShouldNotContain(file.Id);
        body.ShouldNotContain("a private note");
        using var json = JsonDocument.Parse(body);
        json.RootElement.TryGetProperty("files", out var _).ShouldBeFalse();
    }

    [TestCase("read")]
    [TestCase("write")]
    public async Task Library_WhenADeckIsSharedForReading_ShouldNotShowAFilesEntry(string access)
    {
        var deck = await DeckWithSlideAsync();
        using var shared = await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access } } });
        shared.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var alex = ClientFor(TestUser.Alex);
        var before = await LastChangeAsync(alex, "sharedWithMe", deck);
        Clock.Advance(TimeSpan.FromMinutes(1));

        await Client.AddAsync(deck, NAME).OkAsync(HttpStatusCode.Created);

        // The owner's row has the entry, without its mark.
        (await LastChangeAsync(Client, "decks", deck)).ShouldBe($"added {NAME}");
        (await LastChangeAsync(alex, "sharedWithMe", deck)).ShouldBe(before);
    }

    private static async Task<string> LastChangeAsync(HttpClient client, string list, string deck)
    {
        var library = await client.GetFromJsonAsync<JsonElement>("/api/decks");
        var row = library.GetProperty(list).EnumerateArray().Single(r => r.GetProperty("id").GetString() == deck);
        return row.GetProperty("lastChange").GetProperty("summary").GetString()!;
    }
}
