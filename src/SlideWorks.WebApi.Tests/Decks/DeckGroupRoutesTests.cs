using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// The folder, pin and parent routes (C4, C5): who reaches them, what a body must hold, and the shape of each answer.
[TestFixture]
public class DeckGroupRoutesTests : ApiTestFixture
{
    private const string NOTHING = """{"parentId":null,"folderId":null,"fromParentId":null}""";

    [TestCase("POST", "/api/folders", """{"name":"Leadership"}""")]
    [TestCase("PUT", "/api/folders/fld_7Hn2Qw9LpXc4", """{"name":"Leadership"}""")]
    [TestCase("DELETE", "/api/folders/fld_7Hn2Qw9LpXc4", null)]
    [TestCase("PUT", "/api/decks/7Kq2xYp9LmQa/folder", """{"folderId":null}""")]
    [TestCase("PUT", "/api/decks/7Kq2xYp9LmQa/pin", """{"pinned":true}""")]
    [TestCase("PUT", "/api/decks/7Kq2xYp9LmQa/parent", NOTHING)]
    public async Task Routes_WhenSignedOut_ShouldAnswer401(string method, string path, string? body)
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await SendAsync(anonymous, method, path, body);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Move_WhenCalled_ShouldMatchItsSample()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        using var response = await SendAsync(Client, "PUT", $"/api/decks/{deck}/parent", NOTHING);

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), "deck-move.json", ScreenShapes.DeckMove);
    }

    [Test]
    public async Task Folder_WhenCreated_ShouldAnswer201WithAnIdAndTheName()
    {
        using var response = await SendAsync(Client, "POST", "/api/folders", """{"name":"Leadership"}""");

        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        var folder = await response.Content.ReadFromJsonAsync<JsonElement>();
        folder.GetProperty("id").GetString().ShouldNotBeNull().ShouldStartWith("fld_", Case.Sensitive);
        folder.GetProperty("id").GetString()!.Length.ShouldBe(16);
        folder.GetProperty("name").GetString().ShouldBe("Leadership");
    }

    [TestCase("folder", """{"folderId":null}""")]
    [TestCase("pin", """{"pinned":true}""")]
    public async Task FolderAndPin_WhenCalledByTheOwner_ShouldAnswer204(string route, string body)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        using var response = await SendAsync(Client, "PUT", $"/api/decks/{deck}/{route}", body);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    [TestCase("folder", """{"folderId":null}""")]
    [TestCase("pin", """{"pinned":true}""")]
    [TestCase("parent", NOTHING)]
    public async Task DeckRoutes_WhenTheCallerCannotOpenTheDeck_ShouldAnswer404(string route, string body)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        using var stranger = ClientFor(TestUser.Alex);

        using var response = await SendAsync(stranger, "PUT", $"/api/decks/{deck}/{route}", body);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("Deck not found");
    }

    [TestCase("parent", """{"folderId":null,"fromParentId":null}""")]
    [TestCase("parent", """{"parentId":null,"fromParentId":null}""")]
    [TestCase("parent", """{"parentId":null,"folderId":null}""")]
    [TestCase("folder", "{}")]
    [TestCase("pin", "{}")]
    public async Task DeckRoutes_WhenTheBodyLeavesAFieldOut_ShouldAnswer400(string route, string body)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        using var response = await SendAsync(Client, "PUT", $"/api/decks/{deck}/{route}", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, await response.Content.ReadAsStringAsync());
    }

    // "trash" sits where a deck id would.
    [Test]
    public async Task Trash_ShouldStillAnswerBesideTheDeckRoutes()
    {
        using var response = await Client.GetAsync("/api/decks/trash");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("decks").ValueKind.ShouldBe(JsonValueKind.Array);
    }

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, string method, string path, string? body)
        => client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path)
        {
            Content = body == null ? null : new StringContent(body, Encoding.UTF8, "application/json"),
        });
}
