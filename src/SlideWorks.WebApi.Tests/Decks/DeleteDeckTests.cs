using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

[TestFixture]
[CancelAfter(60000)]
public class DeleteDeckTests : ApiTestFixture
{
    [TestCase(false, false)]
    [TestCase(false, true)]
    [TestCase(true, false)]
    [TestCase(true, true)]
    public async Task Delete_WhenOwnerConfirms_ShouldRemoveEmptyOrPopulatedDeckFromLibrariesAndReads(bool mcp, bool populated)
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await using var writer = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        using var shared = ClientFor(TestUser.Alex);
        var deck = await DeckSeed.CreateDeckAsync(owner);
        if (populated)
        {
            await DeckSeed.AddSlideAsync(owner, deck, "quote", """{"quote":"Keep this slide","attribution":"Sam"}""", notes: "Keep these notes");
        }
        using var sharing = await SharingApi.PutAsync(Client, deck, new
        {
            level = "named",
            people = new[] { new { email = TestUser.Alex.Email, access = "write" } },
        });
        sharing.EnsureSuccessStatusCode();
        (await LibraryIdsAsync(Client, "decks")).ShouldContain(deck);
        (await LibraryIdsAsync(shared, "sharedWithMe")).ShouldContain(deck);
        (await AgentDeckIdsAsync(writer)).ShouldContain(deck);

        if (mcp)
        {
            var result = await DeleteOnWireAsync(owner, deck, ",\"confirmed\":true");
            IsError(result).ShouldBeFalse(result.GetRawText());
            result.GetProperty("structuredContent").GetRawText().ShouldBe("""{"deleted":true,"decks_inside":0,"decks_moved_out":0}""");
        }
        else
        {
            using var response = await DeleteAsync(Client, deck, """{"confirmed":true}""");
            response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
            (await response.Content.ReadAsStringAsync()).ShouldBeEmpty();
        }

        (await LibraryIdsAsync(Client, "decks")).ShouldNotContain(deck);
        (await LibraryIdsAsync(shared, "sharedWithMe")).ShouldNotContain(deck);
        (await AgentDeckIdsAsync(owner)).ShouldNotContain(deck);
        (await AgentDeckIdsAsync(writer)).ShouldNotContain(deck);
        using var page = await Client.GetAsync($"/api/decks/{deck}");
        page.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        using var sharedPage = await shared.GetAsync($"/api/decks/{deck}");
        sharedPage.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var read = await McpWire.CallToolAsync(Factory, owner.Tokens.AccessToken, "get_deck", JsonSerializer.Serialize(new { deck }));
        IsError(read).ShouldBeTrue(read.GetRawText());
        McpWire.TextOf(read).ShouldBe("Deck not found");
        using var repeated = await DeleteAsync(Client, deck, """{"confirmed":true}""");
        repeated.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var repeatedTool = await DeleteOnWireAsync(owner, deck, ",\"confirmed\":true");
        IsError(repeatedTool).ShouldBeTrue(repeatedTool.GetRawText());
        McpWire.TextOf(repeatedTool).ShouldBe("Deck not found");
        using var goLive = await Client.PostAsync($"/api/decks/{deck}/live", null);
        goLive.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        await using var presentation = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        var refused = await Should.ThrowAsync<HubException>(() => presentation.JoinAsync(deck, "deleted-deck"));
        refused.Message.ShouldContain("Deck not found", Case.Insensitive);
    }

    [TestCase("private", "read", false)]
    [TestCase("named", "read", false)]
    [TestCase("named", "write", false)]
    [TestCase("link", "read", false)]
    [TestCase("link", "write", false)]
    [TestCase("named", "write", true)]
    public async Task Delete_WhenNonownerKnowsDeck_ShouldRefuseHttpAndMcpWithoutChangingData(string level, string access, bool admin)
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var person = admin ? TestUser.Ada : TestUser.Alex;
        await using var other = await McpTestClient.ConnectAsAsync(Factory, person);
        using var browser = ClientFor(person);
        var deck = await PopulatedDeckAsync(owner);
        using var sharing = await SharingApi.PutAsync(Client, deck, new
        {
            level,
            people = new[] { new { email = person.Email, access } },
        });
        sharing.EnsureSuccessStatusCode();
        var before = await Client.GetStringAsync($"/api/decks/{deck}");
        if (level != "private")
        {
            using var readable = await browser.GetAsync($"/api/play/{deck}");
            readable.StatusCode.ShouldBe(HttpStatusCode.OK);
        }

        using var response = await DeleteAsync(browser, deck, """{"confirmed":true}""");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
        var result = await DeleteOnWireAsync(other, deck, ",\"confirmed\":true");
        IsError(result).ShouldBeTrue(result.GetRawText());
        McpWire.TextOf(result).ShouldBe("Deck not found");
        (await Client.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
    }

    [TestCase("{}", "")]
    [TestCase("{\"confirmed\":false}", ",\"confirmed\":false")]
    [TestCase("{\"confirmed\":null}", ",\"confirmed\":null")]
    public async Task Delete_WhenConfirmationMissingFalseOrNull_ShouldRefuseHttpAndMcpWithoutChangingData(string body, string argument)
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PopulatedDeckAsync(owner);
        var before = await Client.GetStringAsync($"/api/decks/{deck}");

        using var response = await DeleteAsync(Client, deck, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await Client.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
        var result = await DeleteOnWireAsync(owner, deck, argument);
        IsError(result).ShouldBeTrue(result.GetRawText());
        McpWire.TextOf(result).ShouldContain("confirm", Case.Insensitive);
        (await Client.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
    }

    [Test]
    public async Task Delete_WhenAnonymous_ShouldReturn401WithoutChangingData()
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PopulatedDeckAsync(owner);
        var before = await Client.GetStringAsync($"/api/decks/{deck}");
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await DeleteAsync(anonymous, deck, """{"confirmed":true}""");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await Client.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Delete_WhenPresentingOrAudienceLive_ShouldRefuseHttpAndMcpAndPreserveDeck(bool audience)
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PopulatedDeckAsync(owner);
        await using var presentation = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        if (audience)
        {
            using var started = await Client.PostAsync($"/api/decks/{deck}/live", null);
            started.EnsureSuccessStatusCode();
        }
        else
        {
            await presentation.JoinAsync(deck, "delete-refusal");
            var live = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}/live");
            live.GetProperty("live").GetBoolean().ShouldBeFalse();
        }
        var before = await Client.GetStringAsync($"/api/decks/{deck}");
        var liveBefore = await Client.GetStringAsync($"/api/decks/{deck}/live");

        using var response = await DeleteAsync(Client, deck, """{"confirmed":true}""");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await Client.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
        var result = await DeleteOnWireAsync(owner, deck, ",\"confirmed\":true");
        IsError(result).ShouldBeTrue(result.GetRawText());
        (await Client.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
        (await Client.GetStringAsync($"/api/decks/{deck}/live")).ShouldBe(liveBefore);
        if (!audience)
        {
            var state = await presentation.UpdateAsync(deck, 1, 0);
            state.GetProperty("slide").GetInt32().ShouldBe(1);
        }
    }

    [Test]
    public async Task Delete_WhenPreviousPresentationExpired_ShouldAllowDeletion()
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PopulatedDeckAsync(owner);
        await using var presentation = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        await presentation.JoinAsync(deck, "expired-presentation");
        await presentation.LeaveAsync(deck);
        Clock.Advance(TimeSpan.FromMinutes(121));

        using var response = await DeleteAsync(Client, deck, """{"confirmed":true}""");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        using var page = await Client.GetAsync($"/api/decks/{deck}");
        page.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Delete_WhenOldPlayerAndRenderTokenExist_ShouldClosePlayerRenderAndImageReads()
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PopulatedDeckAsync(owner);
        var image = await ImageSeed.UploadAsync(owner, Factory, deck, ImageSeed.SamplePng());
        await SharingApi.PutOkAsync(Client, deck, "link");
        var preview = await McpWire.CallToolAsync(Factory, owner.Tokens.AccessToken, "preview_deck", JsonSerializer.Serialize(new { deck }));
        IsError(preview).ShouldBeFalse(preview.GetRawText());
        var renderUrl = preview.GetProperty("structuredContent").GetProperty("render_url").GetString().ShouldNotBeNull();
        var token = Uri.UnescapeDataString(new Uri(renderUrl.Replace("{slide}", "1", StringComparison.Ordinal)).Fragment["#token=".Length..]);
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var renderer = ClientFor(TestUser.Anonymous);
        renderer.DefaultRequestHeaders.Add("X-Render-Token", token);
        using var playBefore = await anonymous.GetAsync($"/api/play/{deck}");
        playBefore.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var renderBefore = await renderer.GetAsync($"/api/render/{deck}");
        renderBefore.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var imageBefore = await renderer.GetAsync($"/api/images/{image}");
        imageBefore.StatusCode.ShouldBe(HttpStatusCode.OK);

        using var response = await DeleteAsync(Client, deck, """{"confirmed":true}""");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        using var ownerPlay = await Client.GetAsync($"/api/play/{deck}");
        ownerPlay.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        using var oldPlay = await anonymous.GetAsync($"/api/play/{deck}");
        oldPlay.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        using var oldRender = await renderer.GetAsync($"/api/render/{deck}");
        oldRender.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        using var oldImage = await renderer.GetAsync($"/api/images/{image}");
        oldImage.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        using var ownerImage = await Client.GetAsync($"/api/images/{image}");
        ownerImage.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task ToolList_WhenDeleteDeckAdvertised_ShouldRequireConfirmationAndDeclareDestructive()
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var message = await McpWire.SendAsync(Factory, owner.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        var tool = message.GetProperty("result").GetProperty("tools").EnumerateArray().Single(t => t.GetProperty("name").GetString() == "delete_deck");
        var schema = tool.GetProperty("inputSchema");
        schema.GetProperty("required").EnumerateArray().Select(p => p.GetString()).ShouldBe(["deck", "confirmed"], ignoreOrder: true);
        schema.GetProperty("properties").GetProperty("deck").GetProperty("type").GetString().ShouldBe("string");
        var confirmed = schema.GetProperty("properties").GetProperty("confirmed");
        confirmed.GetProperty("type").GetString().ShouldBe("boolean");
        confirmed.TryGetProperty("default", out _).ShouldBeFalse();
        tool.GetProperty("annotations").GetProperty("destructiveHint").GetBoolean().ShouldBeTrue();
    }

    private static async Task<string> PopulatedDeckAsync(McpTestClient owner)
    {
        var deck = await DeckSeed.CreateDeckAsync(owner, parts: ["Keep this part"]);
        await DeckSeed.AddSlideAsync(owner, deck, "quote", """{"quote":"Keep this slide","attribution":"Sam"}""", part: 1, notes: "Keep these notes");
        return deck;
    }

    private static async Task<HttpResponseMessage> DeleteAsync(HttpClient client, string deck, string body)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}")
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        };
        return await client.SendAsync(request);
    }

    private Task<JsonElement> DeleteOnWireAsync(McpTestClient agent, string deck, string confirmation)
        => McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "delete_deck", $$"""{"deck":"{{deck}}"{{confirmation}}}""");

    private static bool IsError(JsonElement result)
        => result.TryGetProperty("isError", out var flag) && flag.GetBoolean();

    private static async Task<List<string?>> LibraryIdsAsync(HttpClient browser, string collection)
    {
        var library = await browser.GetFromJsonAsync<JsonElement>("/api/decks");
        return library.GetProperty(collection).EnumerateArray().Select(row => row.GetProperty("id").GetString()).ToList();
    }

    private async Task<List<string?>> AgentDeckIdsAsync(McpTestClient agent)
    {
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "list_decks", "{}");
        IsError(result).ShouldBeFalse(result.GetRawText());
        return result.GetProperty("structuredContent").GetProperty("decks").EnumerateArray().Select(row => row.GetProperty("id").GetString()).ToList();
    }
}
