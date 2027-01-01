using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The calls the deck file tests make over the routes of a deck's files.
public static class DeckFileRoutes
{
    public static string Url(string deck, string path = "") => $"/api/decks/{deck}/files{path}";

    public static Task<HttpResponseMessage> AddAsync(this HttpClient client, string deck, string name, string query = "", string body = "hello")
        => client.PostAsync(Url(deck, $"?name={Uri.EscapeDataString(name)}{query}"), new StringContent(body));

    public static async Task<JsonElement> OkAsync(this Task<HttpResponseMessage> call, HttpStatusCode status = HttpStatusCode.OK)
    {
        using var response = await call;
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(status, body);
        using var json = JsonDocument.Parse(body);
        return json.RootElement.Clone();
    }

    public static async Task<JsonElement> RefusedAsync(this Task<HttpResponseMessage> call, HttpStatusCode status, string error, string message)
    {
        var body = await call.OkAsync(status);
        body.GetProperty("error").GetString().ShouldBe(error);
        body.GetProperty("message").GetString().ShouldBe(message);
        return body;
    }

    public static async Task<JsonElement> PageAsync(this HttpClient client, string deck)
        => await client.GetAsync($"/api/decks/{deck}").OkAsync();

    public static async Task<IReadOnlyList<JsonElement>> FilesAsync(this HttpClient client, string deck)
        => [.. (await client.PageAsync(deck)).GetProperty("files").GetProperty("items").EnumerateArray()];

    public static async Task<IReadOnlyList<Guid>> SlideIdsAsync(this HttpClient client, string deck)
        => [.. (await client.PageAsync(deck)).GetProperty("slides").EnumerateArray().Select(slide => slide.GetProperty("id").GetGuid())];

    public static async Task<IReadOnlyList<string>> SummariesAsync(this HttpClient client, string deck)
        => [.. (await client.PageAsync(deck)).GetProperty("activity").EnumerateArray().Select(entry => entry.GetProperty("summary").GetString()!)];

    public static IReadOnlyList<int> Numbers(this JsonElement file)
        => [.. file.GetProperty("slides").EnumerateArray().Select(slide => slide.GetProperty("number").GetInt32())];

    public static string Text(this JsonElement element, string member) => element.GetProperty(member).GetString()!;
}
