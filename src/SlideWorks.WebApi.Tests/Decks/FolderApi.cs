using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// The calls the folder, pin and folder tool tests make through the public routes.
public static class FolderApi
{
    public static async Task<string> CreateAsync(HttpClient client, string name)
    {
        using var response = await client.PostAsJsonAsync("/api/folders", new { name });
        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    public static Task<HttpResponseMessage> RenameAsync(HttpClient client, string folderId, string name)
        => client.PutAsJsonAsync($"/api/folders/{folderId}", new { name });

    public static Task<HttpResponseMessage> FileAsync(HttpClient client, string deckId, string? folderId)
        => client.PutAsJsonAsync($"/api/decks/{deckId}/folder", new { folderId });

    public static Task<HttpResponseMessage> PinAsync(HttpClient client, string deckId, bool pinned = true)
        => client.PutAsJsonAsync($"/api/decks/{deckId}/pin", new { pinned });

    public static async Task NoContentAsync(Task<HttpResponseMessage> call)
    {
        using var response = await call;
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    public static async Task RefusedAsync(Task<HttpResponseMessage> call, HttpStatusCode status, string error)
    {
        using var response = await call;
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(status, body);
        using var document = JsonDocument.Parse(body);
        document.RootElement.GetProperty("error").GetString().ShouldBe(error);
    }

    public static async Task<JsonElement> LibraryAsync(HttpClient client)
    {
        using var response = await client.GetAsync("/api/decks");
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        using var document = JsonDocument.Parse(body);
        return document.RootElement.Clone();
    }

    public static IReadOnlyList<(string Id, string Name)> Folders(JsonElement library)
        => [.. library.GetProperty("folders").EnumerateArray().Select(f => (f.GetProperty("id").GetString()!, f.GetProperty("name").GetString()!))];

    public static JsonElement Own(JsonElement library, string deckId) => Row(library, "decks", deckId);

    public static JsonElement Shared(JsonElement library, string deckId) => Row(library, "sharedWithMe", deckId);

    // The folder and the pin on a row of the library.
    public static (string? FolderId, bool Pinned) Placed(JsonElement row)
        => (row.GetProperty("folderId").GetString(), row.GetProperty("pinned").GetBoolean());

    // Shares the deck by name with exactly these people.
    public static async Task ShareAsync(HttpClient owner, string deckId, params TestUser[] people)
        => await Sharing.SharingApi.PutOkAsync(owner, deckId, "named", [.. people.Select(p => p.Email)]);

    private static JsonElement Row(JsonElement library, string list, string deckId)
        => library.GetProperty(list).EnumerateArray().Single(r => r.GetProperty("id").GetString() == deckId);
}
