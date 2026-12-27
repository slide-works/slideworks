using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Decks;

[TestFixture]
[CancelAfter(60000)]
public class RestoreDeckTests : ApiTestFixture
{
    [Test]
    public async Task Trash_WhenOwnedAndSharedDecksDeleted_ShouldListOnlyOwnedDeletedDecksNewestFirstOnHttpAndMcp()
    {
        var person = TestUser.NewApproved();
        using var browser = ClientFor(person);
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, person);
        var older = await DeckSeed.CreateDeckAsync(owner, "Older deletion");
        var firstTie = await DeckSeed.CreateDeckAsync(owner, "First tied deletion");
        var secondTie = await DeckSeed.CreateDeckAsync(owner, "Second tied deletion");
        var active = await DeckSeed.CreateDeckAsync(owner, "Still active");
        var shared = await SharingApi.CreateDeckAsync(Client, "Someone else's deleted deck");
        using var sharing = await SharingApi.PutAsync(Client, shared, new
        {
            level = "named",
            people = new[] { new { email = person.Email, access = "write" } },
        });
        sharing.EnsureSuccessStatusCode();
        using var deleteShared = await DeleteAsync(Client, shared);
        deleteShared.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        using var deleteOlder = await DeleteAsync(browser, older);
        deleteOlder.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        Clock.Advance(TimeSpan.FromMinutes(5));
        using var deleteFirst = await DeleteAsync(browser, firstTie);
        deleteFirst.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        using var deleteSecond = await DeleteAsync(browser, secondTie);
        deleteSecond.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var titles = new Dictionary<string, string>
        {
            [older] = "Older deletion",
            [firstTie] = "First tied deletion",
            [secondTie] = "Second tied deletion",
        };

        using var response = await browser.GetAsync("/api/decks/trash");
        var result = await McpWire.CallToolAsync(Factory, owner.Tokens.AccessToken, "list_deleted_decks", "{}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var trash = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(trash, "decks-trash.json", ScreenShapes.DecksTrash);
        // The two tied decks come in the database's own collation order, which differs between SQLite and Postgres.
        var listed = Ids(trash).ToArray();
        listed.Length.ShouldBe(3);
        listed.Take(2).ShouldBe([firstTie, secondTie], ignoreOrder: true);
        listed[2].ShouldBe(older);
        Ids(trash).ShouldNotContain(active);
        Ids(trash).ShouldNotContain(shared);
        trash.GetProperty("decks").EnumerateArray().Select(row => row.GetProperty("title").GetString())
            .ShouldBe(listed.Select(id => titles[id.ShouldNotBeNull()]));
        trash.GetProperty("decks").EnumerateArray().ShouldAllBe(row => !string.IsNullOrWhiteSpace(row.GetProperty("deletedLabel").GetString()));
        trash.GetProperty("decks").EnumerateArray().Select(row => row.GetProperty("deletedLabel").GetString())
            .ShouldAllBe(label => label!.StartsWith("Deleted ", StringComparison.Ordinal));
        IsError(result).ShouldBeFalse(result.GetRawText());
        var wireTrash = result.GetProperty("structuredContent");
        JsonShape.AssertMatches(wireTrash, "decks-trash.json", ScreenShapes.DecksTrash);
        wireTrash.GetRawText().ShouldBe(trash.GetRawText());
        var schemas = await McpWire.InputSchemasAsync(Factory, owner.Tokens.AccessToken);
        schemas["list_deleted_decks"].GetProperty("properties").EnumerateObject().ShouldBeEmpty();
    }

    [TestCase(false, "private")]
    [TestCase(false, "named")]
    [TestCase(false, "link")]
    [TestCase(true, "private")]
    [TestCase(true, "named")]
    [TestCase(true, "link")]
    public async Task Restore_WhenOwnerConfirms_ShouldPreserveDeckAndResumeOnlyPreviousSharing(bool mcp, string level)
    {
        var person = TestUser.NewApproved();
        using var browser = ClientFor(person);
        using var writer = ClientFor(TestUser.Alex);
        using var reader = ClientFor(TestUser.Mira);
        using var anonymous = ClientFor(TestUser.Anonymous);
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, person);
        await using var sharedAgent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var deck = await PopulatedDeckAsync(owner);
        var image = await ImageSeed.UploadAsync(owner, Factory, deck, ImageSeed.SamplePng());
        await DeckSeed.AddSlideAsync(owner, deck, "image", JsonSerializer.Serialize(new { headline = "Retained illustration", image = new { image, alt = "Planning board" } }), part: 1);
        using var look = await browser.PutAsJsonAsync($"/api/decks/{deck}/look", new { template = "workshop", palette = "ember", logo = image, draft = true, chrome = new { tracker = false, footer = "off" } });
        look.EnsureSuccessStatusCode();
        using var sharing = await SharingApi.PutAsync(browser, deck, new
        {
            level,
            people = new[]
            {
                new { email = TestUser.Alex.Email, access = "write" },
                new { email = TestUser.Mira.Email, access = "read" },
            },
        });
        sharing.EnsureSuccessStatusCode();
        var before = await browser.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}");
        var contentBefore = await GetDeckOnWireAsync(owner, deck);
        var sharingBefore = await browser.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}/sharing");
        var imageBefore = await browser.GetByteArrayAsync($"/api/images/{image}");
        var playerBefore = await browser.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");
        Clock.Advance(TimeSpan.FromMinutes(1));
        using var deleted = await DeleteAsync(browser, deck);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await TrashIdsAsync(browser)).ShouldContain(deck);
        using var hidden = await writer.GetAsync($"/api/decks/{deck}");
        hidden.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        Clock.Advance(TimeSpan.FromMinutes(1));
        using var events = DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

        if (mcp)
        {
            var result = await RestoreOnWireAsync(owner, deck, ",\"confirmed\":true");
            IsError(result).ShouldBeFalse(result.GetRawText());
            result.GetProperty("structuredContent").GetRawText().ShouldBe("""{"restored":true,"decks_inside":0}""");
        }
        else
        {
            using var response = await RestoreAsync(browser, deck, """{"confirmed":true}""");
            response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
            (await response.Content.ReadAsStringAsync()).ShouldBeEmpty();
        }

        (await events.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>().DeckId.ShouldBe(deck);
        var restored = await browser.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}");
        JsonShape.AssertMatches(restored, "deck-page.json", ScreenShapes.DeckPage);
        restored.GetProperty("revision").GetInt64().ShouldBe(before.GetProperty("revision").GetInt64() + 2);
        foreach (var field in new[] { "id", "slug", "title", "author", "parts", "look", "slides", "playUrl", "sharing" })
        {
            restored.GetProperty(field).GetRawText().ShouldBe(before.GetProperty(field).GetRawText(), field);
        }
        (await GetDeckOnWireAsync(owner, deck)).GetRawText().ShouldBe(contentBefore.GetRawText());
        var sharingAfter = await browser.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}/sharing");
        foreach (var field in new[] { "level", "viewers", "link", "owner", "people" })
        {
            sharingAfter.GetProperty(field).GetRawText().ShouldBe(sharingBefore.GetProperty(field).GetRawText(), field);
        }
        sharingAfter.GetProperty("lastChange").GetProperty("actor").GetString().ShouldBe(person.Name);
        sharingAfter.GetProperty("lastChange").GetProperty("actorKind").GetString().ShouldBe("person");
        sharingAfter.GetProperty("lastChange").GetProperty("atLabel").GetString().ShouldBe("2 min ago");
        (await browser.GetByteArrayAsync($"/api/images/{image}")).ShouldBe(imageBefore);
        (await browser.GetFromJsonAsync<JsonElement>($"/api/play/{deck}")).GetRawText().ShouldBe(playerBefore.GetRawText());
        (await TrashIdsAsync(browser)).ShouldNotContain(deck);
        (await LibraryIdsAsync(browser, "decks")).ShouldContain(deck);
        var activity = restored.GetProperty("activity").EnumerateArray().ToArray();
        activity.Length.ShouldBe(before.GetProperty("activity").GetArrayLength() + 2);
        activity[0].GetProperty("summary").GetString().ShouldBe("restored the deck");
        activity[0].GetProperty("via").GetString().ShouldBe(mcp ? "mcp" : "web");
        activity[0].GetProperty("actorKind").GetString().ShouldBe(mcp ? "agent" : "person");
        activity[0].GetProperty("tool").GetString().ShouldBe(mcp ? "restore_deck" : null);
        activity[1].GetProperty("summary").GetString().ShouldBe("deleted the deck");
        using var publicPlayer = await anonymous.GetAsync($"/api/play/{deck}");
        publicPlayer.StatusCode.ShouldBe(level == "link" ? HttpStatusCode.OK : HttpStatusCode.NotFound);
        using var sharedPlayer = await reader.GetAsync($"/api/play/{deck}");
        sharedPlayer.StatusCode.ShouldBe(level == "private" ? HttpStatusCode.NotFound : HttpStatusCode.OK);
        var sharedIds = await LibraryIdsAsync(writer, "sharedWithMe");
        sharedIds.Contains(deck).ShouldBe(level != "private");
        using var readerEdit = await reader.PutAsJsonAsync($"/api/decks/{deck}/look", new { draft = false });
        readerEdit.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        using var writerEdit = await writer.PutAsJsonAsync($"/api/decks/{deck}/look", new { draft = false });
        writerEdit.StatusCode.ShouldBe(level == "private" ? HttpStatusCode.NotFound : HttpStatusCode.OK);
        var agentEdit = await McpWire.CallToolAsync(Factory, sharedAgent.Tokens.AccessToken, "set_notes", JsonSerializer.Serialize(new { deck, notes = new[] { new { slide = 1, text = "Edited after recovery" } } }));
        IsError(agentEdit).ShouldBe(level == "private", agentEdit.GetRawText());
        if (level == "private")
        {
            McpWire.TextOf(agentEdit).ShouldBe("Deck not found");
        }
        else
        {
            var edited = await browser.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}");
            edited.GetProperty("slides")[0].GetProperty("notes").GetString().ShouldBe("Edited after recovery");
        }
        var unchanged = await browser.GetStringAsync($"/api/decks/{deck}");
        using var repeated = await RestoreAsync(browser, deck, """{"confirmed":true}""");
        repeated.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var repeatedTool = await RestoreOnWireAsync(owner, deck, ",\"confirmed\":true");
        IsError(repeatedTool).ShouldBeTrue(repeatedTool.GetRawText());
        McpWire.TextOf(repeatedTool).ShouldBe("Deck not found");
        (await browser.GetStringAsync($"/api/decks/{deck}")).ShouldBe(unchanged);
        var rename = await McpWire.CallToolAsync(Factory, owner.Tokens.AccessToken, "set_title", JsonSerializer.Serialize(new { deck, title = "Recovered planning" }));
        IsError(rename).ShouldBeFalse(rename.GetRawText());
        (await browser.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}")).GetProperty("title").GetString().ShouldBe("Recovered planning");
        using var deletedAgain = await DeleteAsync(browser, deck);
        deletedAgain.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await TrashIdsAsync(browser)).ShouldContain(deck);
    }

    [TestCase("named", "read", false)]
    [TestCase("named", "write", false)]
    [TestCase("link", "read", false)]
    [TestCase("link", "write", false)]
    [TestCase("private", "write", false)]
    [TestCase("named", "write", true)]
    public async Task Restore_WhenNonownerKnowsActiveMissingOrDeletedDeck_ShouldRefuseWithoutLeakingTrashOrChangingData(string level, string access, bool admin)
    {
        var person = TestUser.NewApproved();
        var otherPerson = admin ? TestUser.Ada : TestUser.NewApproved();
        using var browser = ClientFor(person);
        using var otherBrowser = ClientFor(otherPerson);
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, person);
        await using var other = await McpTestClient.ConnectAsAsync(Factory, otherPerson);
        var active = await PopulatedDeckAsync(owner);
        var deleted = await PopulatedDeckAsync(owner);
        foreach (var deck in new[] { active, deleted })
        {
            using var sharing = await SharingApi.PutAsync(browser, deck, new
            {
                level,
                people = new[] { new { email = otherPerson.Email, access } },
            });
            sharing.EnsureSuccessStatusCode();
        }
        var deletedContent = await GetDeckOnWireAsync(owner, deleted);
        var before = await browser.GetStringAsync($"/api/decks/{active}");
        using var deletion = await DeleteAsync(browser, deleted);
        deletion.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var trashBefore = await browser.GetStringAsync("/api/decks/trash");
        var ownTrash = await DeckSeed.CreateDeckAsync(other, "My own deleted deck");
        using var deleteOwn = await DeleteAsync(otherBrowser, ownTrash);
        deleteOwn.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        foreach (var target in new[] { active, deleted, "nOsUcHdEcK00" })
        {
            using var response = await RestoreAsync(otherBrowser, target, """{"confirmed":true}""");
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("Deck not found");
            var result = await RestoreOnWireAsync(other, target, ",\"confirmed\":true");
            IsError(result).ShouldBeTrue(result.GetRawText());
            McpWire.TextOf(result).ShouldBe("Deck not found");
            using var unconfirmed = await RestoreAsync(otherBrowser, target, """{"confirmed":false}""");
            unconfirmed.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        }

        var otherTrash = await TrashIdsAsync(otherBrowser);
        otherTrash.ShouldContain(ownTrash);
        otherTrash.ShouldNotContain(active);
        otherTrash.ShouldNotContain(deleted);
        var listed = await McpWire.CallToolAsync(Factory, other.Tokens.AccessToken, "list_deleted_decks", "{}");
        IsError(listed).ShouldBeFalse(listed.GetRawText());
        var wireIds = Ids(listed.GetProperty("structuredContent"));
        wireIds.ShouldContain(ownTrash);
        wireIds.ShouldNotContain(active);
        wireIds.ShouldNotContain(deleted);
        (await browser.GetStringAsync($"/api/decks/{active}")).ShouldBe(before);
        (await browser.GetStringAsync("/api/decks/trash")).ShouldBe(trashBefore);
        using var restore = await RestoreAsync(browser, deleted, """{"confirmed":true}""");
        restore.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await GetDeckOnWireAsync(owner, deleted)).GetRawText().ShouldBe(deletedContent.GetRawText());
    }

    [TestCase("{}", "")]
    [TestCase("{\"confirmed\":false}", ",\"confirmed\":false")]
    [TestCase("{\"confirmed\":null}", ",\"confirmed\":null")]
    [TestCase("{\"confirmed\":\"true\"}", ",\"confirmed\":\"true\"")]
    [TestCase("{\"confirmed\":1}", ",\"confirmed\":1")]
    public async Task Restore_WhenConfirmationIsNotBooleanTrue_ShouldRefuseHttpAndMcpWithoutChangingDeletedDeck(string body, string argument)
    {
        var person = TestUser.NewApproved();
        using var browser = ClientFor(person);
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, person);
        var deck = await PopulatedDeckAsync(owner);
        var before = await browser.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}");
        var contentBefore = await GetDeckOnWireAsync(owner, deck);
        using var deleted = await DeleteAsync(browser, deck);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var trashBefore = await browser.GetStringAsync("/api/decks/trash");

        using var response = await RestoreAsync(browser, deck, body);
        var result = await RestoreOnWireAsync(owner, deck, argument);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        IsError(result).ShouldBeTrue(result.GetRawText());
        McpWire.TextOf(result).ShouldContain("confirm", Case.Insensitive);
        (await browser.GetStringAsync("/api/decks/trash")).ShouldBe(trashBefore);
        using var hidden = await browser.GetAsync($"/api/decks/{deck}");
        hidden.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        using var valid = await RestoreAsync(browser, deck, """{"confirmed":true}""");
        valid.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var restored = await browser.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}");
        restored.GetProperty("revision").GetInt64().ShouldBe(before.GetProperty("revision").GetInt64() + 2);
        restored.GetProperty("activity").GetArrayLength().ShouldBe(before.GetProperty("activity").GetArrayLength() + 2);
        (await GetDeckOnWireAsync(owner, deck)).GetRawText().ShouldBe(contentBefore.GetRawText());
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Restore_WhenOwnerTargetsActiveOrMissingDeck_ShouldReturnNotFoundWithoutChangingActiveDeck(bool missing)
    {
        var person = TestUser.NewApproved();
        using var browser = ClientFor(person);
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, person);
        var deck = await PopulatedDeckAsync(owner);
        var target = missing ? "nOsUcHdEcK00" : deck;
        var before = await browser.GetStringAsync($"/api/decks/{deck}");

        using var response = await RestoreAsync(browser, target, """{"confirmed":true}""");
        var result = await RestoreOnWireAsync(owner, target, ",\"confirmed\":true");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        IsError(result).ShouldBeTrue(result.GetRawText());
        McpWire.TextOf(result).ShouldBe("Deck not found");
        (await browser.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
        (await TrashIdsAsync(browser)).ShouldNotContain(deck);
        using var unconfirmed = await RestoreAsync(browser, target, """{"confirmed":false}""");
        unconfirmed.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Recovery_WhenAnonymous_ShouldRequireAuthenticationForBothHttpRoutesAndMcpTools()
    {
        var person = TestUser.NewApproved();
        using var browser = ClientFor(person);
        using var anonymous = ClientFor(TestUser.Anonymous);
        var deck = await SharingApi.CreateDeckAsync(browser);
        using var deleted = await DeleteAsync(browser, deck);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var before = await browser.GetStringAsync("/api/decks/trash");

        using var list = await anonymous.GetAsync("/api/decks/trash");
        using var restore = await RestoreAsync(anonymous, deck, """{"confirmed":true}""");

        list.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        restore.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        foreach (var tool in new[] { "list_deleted_decks", "restore_deck" })
        {
            var arguments = tool == "restore_deck" ? JsonSerializer.Serialize(new { deck, confirmed = true }) : "{}";
            using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp")
            {
                Content = new StringContent($$$"""{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"{{{tool}}}","arguments":{{{arguments}}}}}""", Encoding.UTF8, "application/json"),
            };
            request.Headers.Accept.ParseAdd("application/json");
            request.Headers.Accept.ParseAdd("text/event-stream");
            using var result = await anonymous.SendAsync(request);
            result.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        }
        (await browser.GetStringAsync("/api/decks/trash")).ShouldBe(before);
    }

    [Test]
    public async Task ToolList_WhenRecoveryAdvertised_ShouldRequireBooleanConfirmationAndDeclareSharingRisk()
    {
        await using var owner = await McpTestClient.ConnectAsAsync(Factory, TestUser.NewApproved());

        var message = await McpWire.SendAsync(Factory, owner.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        var tool = message.GetProperty("result").GetProperty("tools").EnumerateArray().Single(t => t.GetProperty("name").GetString() == "restore_deck");
        var schema = tool.GetProperty("inputSchema");
        schema.GetProperty("required").EnumerateArray().Select(p => p.GetString()).ShouldBe(["deck", "confirmed"], ignoreOrder: true);
        var confirmed = schema.GetProperty("properties").GetProperty("confirmed");
        confirmed.GetProperty("type").GetString().ShouldBe("boolean");
        confirmed.TryGetProperty("default", out _).ShouldBeFalse();
        tool.GetProperty("annotations").GetProperty("destructiveHint").GetBoolean().ShouldBeTrue();
        tool.GetProperty("description").GetString().ShouldNotBeNull().ShouldContain("sharing", Case.Insensitive);
    }

    private static async Task<string> PopulatedDeckAsync(McpTestClient owner)
    {
        var deck = await DeckSeed.CreateDeckAsync(owner, "Recover planning", ["Keep this part"], "Planning team");
        await DeckSeed.AddSlideAsync(owner, deck, "quote", """{"quote":"Keep this slide","attribution":"Planning team"}""", part: 1, notes: "Keep these notes");
        return deck;
    }

    private static async Task<HttpResponseMessage> DeleteAsync(HttpClient browser, string deck)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}")
        {
            Content = JsonContent.Create(new { confirmed = true }),
        };
        return await browser.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> RestoreAsync(HttpClient browser, string deck, string body)
    {
        using var content = new StringContent(body, Encoding.UTF8, "application/json");
        return await browser.PostAsync($"/api/decks/{deck}/restore", content);
    }

    private Task<JsonElement> RestoreOnWireAsync(McpTestClient agent, string deck, string confirmation)
        => McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "restore_deck", $$"""{"deck":"{{deck}}"{{confirmation}}}""");

    private async Task<JsonElement> GetDeckOnWireAsync(McpTestClient agent, string deck)
    {
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "get_deck", JsonSerializer.Serialize(new { deck }));
        IsError(result).ShouldBeFalse(result.GetRawText());
        return result.GetProperty("structuredContent");
    }

    private static bool IsError(JsonElement result)
        => result.TryGetProperty("isError", out var flag) && flag.GetBoolean();

    private static string?[] Ids(JsonElement trash)
        => trash.GetProperty("decks").EnumerateArray().Select(row => row.GetProperty("id").GetString()).ToArray();

    private static async Task<string?[]> TrashIdsAsync(HttpClient browser)
        => Ids(await browser.GetFromJsonAsync<JsonElement>("/api/decks/trash"));

    private static async Task<string?[]> LibraryIdsAsync(HttpClient browser, string collection)
    {
        var library = await browser.GetFromJsonAsync<JsonElement>("/api/decks");
        return library.GetProperty(collection).EnumerateArray().Select(row => row.GetProperty("id").GetString()).ToArray();
    }
}
