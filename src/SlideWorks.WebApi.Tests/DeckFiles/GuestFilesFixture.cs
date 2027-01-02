using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// What the guest file tests share: a live deck, and a guest who is in the room.
public abstract class GuestFilesFixture : ApiTestFixture
{
    protected GuestPhone NewPhone() => new(Factory, PublicUrl);

    protected async Task<(string Deck, string Code)> GoLiveAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Why", "items": ["One", "Two"] }""");
        return (deck, await StartAsync(deck));
    }

    // Go live, and the deck's join code.
    protected async Task<string> StartAsync(string deck)
        => (await Client.PostAsync($"/api/decks/{deck}/live", null).OkAsync()).Text("code");

    protected async Task EndAsync(string deck)
    {
        using var response = await Client.DeleteAsync($"/api/decks/{deck}/live");
        response.IsSuccessStatusCode.ShouldBeTrue();
    }

    // A file for the audience that goes with no slide, so a session has it from the start.
    protected async Task<string> GivenFileAsync(string deck, string name = "handout.pdf", string content = "0123456789")
        => (await DeckFileSeed.AddAsync(Factory, deck, name, [System.Text.Encoding.UTF8.GetBytes(content)], toAudience: true)).Id;

    // Opens the join page and takes a seat over the hub, as the guest page does.
    protected async Task JoinAsync(GuestPhone phone, string code)
    {
        await phone.OpenAsync(code);
        await using var connection = await GuestClient.ConnectAsync(Factory, guestId: phone.GuestId);
        await connection.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
    }

    protected static async Task GoneAsync(Task<HttpResponseMessage> call)
        => await call.RefusedAsync(HttpStatusCode.NotFound, "file_not_found", "That file is no longer in this deck.");
}
