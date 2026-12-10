using System.Text.Json;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Mcp;

// update_playbook and delete_playbook over the wire against the real store, no fake, so each refusal comes from the write
// path itself: the owner check, the revision check and validation. Rows are seeded with PlaybookRowSeed, one per test with
// its own short name because the database is shared by the fixture.
[TestFixture]
[CancelAfter(60000)]
public class PlaybookWriteToolsStoreTests : ApiTestFixture
{
    private const string NOT_OWNER = "not_owner: Only the owner can change this playbook. Duplicate it to make your own copy.";

    [Test]
    public async Task UpdatePlaybook_WhenSharee_ShouldReturnToolErrorNotOwner()
    {
        var id = await SharedWithAlexAsync("store-upd-sharee");

        var result = await CallAsync(TestUser.Alex, "update_playbook", $$"""{"playbook":"{{id}}","name":"Hijack"}""");

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe(NOT_OWNER);
        (await ReadNameAsync(TestUser.Sam, id)).ShouldBe("Seeded playbook");
    }

    [Test]
    public async Task UpdatePlaybook_WhenStranger_ShouldReturnNotFoundToolError()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "store-upd-stranger");

        var result = await CallAsync(TestUser.Mira, "update_playbook", $$"""{"playbook":"{{id}}","name":"Hijack"}""");

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe($"No playbook {id}.");
    }

    [Test]
    public async Task UpdatePlaybook_WhenStale_ShouldReturnToolErrorRevisionStale()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "store-upd-stale");

        var result = await CallAsync(TestUser.Sam, "update_playbook", $$"""{"playbook":"{{id}}","name":"Late","revision":7}""");

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("revision_stale: This playbook changed after you opened it.");
        (await ReadNameAsync(TestUser.Sam, id)).ShouldBe("Seeded playbook");
    }

    [Test]
    public async Task UpdatePlaybook_WhenShortNameInvalid_ShouldNameTheField()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "store-upd-field");

        var result = await CallAsync(TestUser.Sam, "update_playbook", $$"""{"playbook":"{{id}}","shortName":"Not Valid!"}""");

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("short_name_invalid (shortName): Short names use lowercase letters, digits and hyphens, 2 to 40 characters.");
    }

    [Test]
    public async Task DeletePlaybook_WhenNotOwner_ShouldReturnToolError()
    {
        var id = await SharedWithAlexAsync("store-del-sharee");

        var result = await CallAsync(TestUser.Alex, "delete_playbook", $$"""{"playbook":"{{id}}"}""");

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe(NOT_OWNER);
        (await ReadNameAsync(TestUser.Sam, id)).ShouldBe("Seeded playbook");
    }

    [Test]
    public async Task DeletePlaybook_WhenShortNameAmbiguous_ShouldRefuseWithCandidatesAndKeepBoth()
    {
        var mine = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "store-del-twin", name: "Sam twin");
        var theirs = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Alex, "store-del-twin", name: "Alex twin");
        await PlaybookRowSeed.ViewerAsync(Factory, theirs, TestUser.Sam.Email);
        await PlaybookRowSeed.AccessAsync(Factory, theirs, DeckSharing.Named);

        var result = await CallAsync(TestUser.Sam, "delete_playbook", """{"playbook":"store-del-twin"}""");

        IsError(result).ShouldBeTrue();
        var text = McpWire.TextOf(result);
        text.ShouldContain("Ask the person which one they mean");
        text.ShouldContain($"- {mine}: Sam twin (yours)");
        text.ShouldContain($"- {theirs}: Alex twin (shared by {TestUser.Alex.Name})");
        (await ReadNameAsync(TestUser.Sam, mine)).ShouldBe("Sam twin");
        (await ReadNameAsync(TestUser.Sam, theirs)).ShouldBe("Alex twin");
    }

    private async Task<string> SharedWithAlexAsync(string shortName)
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, shortName);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        await PlaybookRowSeed.AccessAsync(Factory, id, DeckSharing.Named);
        return id;
    }

    private async Task<string> ReadNameAsync(TestUser person, string id)
    {
        var result = await CallAsync(person, "get_playbook", $$"""{"playbook":"{{id}}"}""");
        IsError(result).ShouldBeFalse(result.GetRawText());
        return result.GetProperty("structuredContent").GetProperty("playbook").GetProperty("name").GetString()!;
    }

    private async Task<JsonElement> CallAsync(TestUser person, string tool, string argumentsJson)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person, "Claude");
        return await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, argumentsJson);
    }

    private static bool IsError(JsonElement result) => result.TryGetProperty("isError", out var flag) && flag.GetBoolean();
}
