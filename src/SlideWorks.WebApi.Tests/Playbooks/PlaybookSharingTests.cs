using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Mcp;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// What the people a playbook is shared with get, and what they don't (C9, C10). Sam owns the playbooks, Alex is the one on
// the list and Mira owns pages or is on none. Grants and levels are seeded by row; everything is read and saved over HTTP
// and MCP. A page Alex can't open is called HIDDEN_NAME, which must reach Alex nowhere.
[TestFixture]
[CancelAfter(60000)]
public class PlaybookSharingTests : ApiTestFixture
{
    private const string HIDDEN_NAME = "Zebra ledger";
    private const string HIDDEN_SHORT = "zebra-ledger";
    private const string HIDDEN_TEXT = "Count every zebra.";
    private const string PUBLIC_ONLY = "This playbook is public, so it can only use public pages.";

    private CapturingLoggerProvider? _logs;

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    protected override Action<IServiceCollection>? ConfigureTestServices => services => _logs = CapturingLoggerProvider.Replace<GetPlaybookTool>(services);

    [Test]
    public async Task Update_WhenSharedToEditByEmail_ShouldSave()
    {
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);

        using var response = await SaveAsync(TestUser.Alex, await ViewAsync(TestUser.Alex, id), "By email");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var saved = await response.Content.ReadFromJsonAsync<JsonElement>();
        Text(saved, "source").ShouldBe("shared");
        Text(saved, "owner").ShouldBe(TestUser.Sam.Name);
        saved.GetProperty("isOwner").GetBoolean().ShouldBeFalse();
        saved.GetProperty("canEdit").GetBoolean().ShouldBeTrue();
        saved.GetProperty("through").ValueKind.ShouldBe(JsonValueKind.Null);
        saved.GetProperty("shared").ValueKind.ShouldBe(JsonValueKind.Null);
        Text(await ViewAsync(TestUser.Sam, id), "name").ShouldBe("By email");
    }

    [Test]
    public async Task Update_WhenSharedToEditThroughATeam_ShouldSaveAndNameTheTeam()
    {
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync(), DeckViewerAccess.Write);

        using var response = await SaveAsync(TestUser.Alex, await ViewAsync(TestUser.Alex, id), "By team");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Text(await response.Content.ReadFromJsonAsync<JsonElement>(), "through").ShouldBe("Payments");
        var row = await RowAsync(TestUser.Alex, "sharedWithMe", id);
        Text(row, "name").ShouldBe("By team");
        Text(row, "source").ShouldBe("shared");
        Text(row, "through").ShouldBe("Payments");
        row.GetProperty("canEdit").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Update_WhenSharedToView_ShouldRefuseNotOwner()
    {
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email);

        using var response = await SaveAsync(TestUser.Alex, await ViewAsync(TestUser.Alex, id), "Viewer's");

        await ShouldRefuseAsync(response, "not_owner");
        (await RowAsync(TestUser.Alex, "sharedWithMe", id)).GetProperty("canEdit").GetBoolean().ShouldBeFalse();
    }

    [TestCase(true, HttpStatusCode.OK)]
    [TestCase(false, HttpStatusCode.BadRequest)]
    public async Task Update_WhenPublic_ShouldFollowEveryoneCanEdit(bool everyoneCanEdit, HttpStatusCode expected)
    {
        var id = await PlaybookAsync(Visibility.Public);
        await TeamSeed.PlaybookLevelAsync(Factory, id, Visibility.Public, everyoneCanEdit);

        using var response = await SaveAsync(TestUser.Mira, await ViewAsync(TestUser.Mira, id), "Anyone's");

        response.StatusCode.ShouldBe(expected);
        var row = await RowAsync(TestUser.Mira, "public", id);
        row.GetProperty("canEdit").GetBoolean().ShouldBe(everyoneCanEdit);
        Text(row, "source").ShouldBe("public");
    }

    [Test]
    public async Task List_WhenSharedAndPublic_ShouldShowItOnceUnderSharedWithMe()
    {
        var id = await PlaybookAsync(Visibility.Public);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email);

        var list = await ListAsync(TestUser.Alex);

        Ids(list, "sharedWithMe").ShouldContain(id);
        Ids(list, "public").ShouldNotContain(id);
        Ids(list, "mine").ShouldNotContain(id);
        Text(await ViewAsync(TestUser.Alex, id), "source").ShouldBe("shared");
    }

    [Test]
    public async Task Update_WhenTheEditorLosesAccessAfterOpening_ShouldRefuse()
    {
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        var opened = await ViewAsync(TestUser.Alex, id);
        await TeamSeed.RemovePlaybookPersonAsync(Factory, id, TestUser.Alex.Email);

        using var response = await SaveAsync(TestUser.Alex, opened, "Too late");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        Text(await ViewAsync(TestUser.Sam, id), "name").ShouldBe("Shared playbook");
    }

    [Test]
    public async Task Update_WhenAnotherEditorSavedTheSameRevision_ShouldBeStale()
    {
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Mira.Email, DeckViewerAccess.Write);
        var alex = await ViewAsync(TestUser.Alex, id);
        var mira = await ViewAsync(TestUser.Mira, id);
        (await SaveAsync(TestUser.Alex, alex, "First")).StatusCode.ShouldBe(HttpStatusCode.OK);

        using var response = await SaveAsync(TestUser.Mira, mira, "Second");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        Text(await ViewAsync(TestUser.Sam, id), "name").ShouldBe("First");
    }

    [Test]
    public async Task Delete_WhenAnEditorAsks_ShouldRefuse()
    {
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);

        using var app = await ClientFor(TestUser.Alex).DeleteAsync($"/api/playbooks/{id}");
        var tool = await CallAsync(TestUser.Alex, "delete_playbook", $$"""{"playbook":"{{id}}"}""");

        await ShouldRefuseAsync(app, "not_owner");
        IsError(tool).ShouldBeTrue();
        McpWire.TextOf(tool).ShouldStartWith("not_owner:");
        Text(await ViewAsync(TestUser.Sam, id), "name").ShouldBe("Shared playbook");
    }

    // Why the page is hidden from Alex: never public, made private, deleted, or shared with other people only.
    [TestCase("private")]
    [TestCase("madePrivate")]
    [TestCase("deleted")]
    [TestCase("named")]
    public async Task Get_WhenAPageIsNotShared_ShouldHideItsName(string how)
    {
        var (id, page) = await SharedWithHiddenPageAsync(how, DeckViewerAccess.Read);

        var view = await ViewAsync(TestUser.Alex, id);
        var joined = await ClientFor(TestUser.Alex).GetStringAsync($"/api/playbooks/{id}/joined");
        var list = await ClientFor(TestUser.Alex).GetStringAsync("/api/playbooks");
        var brief = await CallAsync(TestUser.Alex, "get_playbook", $$"""{"playbook":"{{id}}"}""");
        var tools = await CallAsync(TestUser.Alex, "list_playbooks", "{}");

        var part = view.GetProperty("parts")[0];
        Text(part, "pageId").ShouldBe(page);
        Text(part.GetProperty("missing"), "why").ShouldBe("notShared");
        part.GetProperty("missing").GetProperty("since").ValueKind.ShouldBe(JsonValueKind.Null);
        part.GetProperty("name").ValueKind.ShouldBe(JsonValueKind.Null);
        part.GetProperty("shortName").ValueKind.ShouldBe(JsonValueKind.Null);
        Text(part, "owner").ShouldBe(TestUser.Mira.Name);
        (await RowAsync(TestUser.Alex, "sharedWithMe", id)).GetProperty("parts").GetProperty("missing").GetInt32().ShouldBe(1);
        Text(JsonDocument.Parse(joined).RootElement, "text")
            .ShouldNotBeNull()
            .ShouldContain("<!-- part 1 -->\nThis part is a page you can't open. Build without it, and tell the person at the end that part 1 was skipped.");
        McpWire.TextOf(brief).ShouldContain($"By {TestUser.Sam.Name}, shared with you.");
        McpWire.TextOf(brief).ShouldContain("<!-- part 1 -->\nThis part is a page you can't open.");
        list.ShouldContain(id);
        tools.GetRawText().ShouldContain(id);
        _logs!.Lines.ShouldContain(line => line.Contains($"PlaybookRead {id} shared"));
        string[] everything = [view.GetRawText(), joined, list, brief.GetRawText(), tools.GetRawText(), .. _logs.Lines];
        foreach (var seen in everything)
        {
            seen.ShouldNotContain(HIDDEN_NAME);
            seen.ShouldNotContain(HIDDEN_SHORT);
            seen.ShouldNotContain(HIDDEN_TEXT);
        }
    }

    [TestCase("madePrivate", "private")]
    [TestCase("deleted", "deleted")]
    public async Task Get_WhenTheOwnersPageWasPublicBefore_ShouldStillNameItForTheOwnerOnly(string how, string why)
    {
        var (id, _) = await SharedWithHiddenPageAsync(how, DeckViewerAccess.Read);

        var part = (await ViewAsync(TestUser.Sam, id)).GetProperty("parts")[0];

        Text(part.GetProperty("missing"), "why").ShouldBe(why);
        Text(part, "name").ShouldBe(HIDDEN_NAME);
        part.GetProperty("missing").GetProperty("since").ValueKind.ShouldBe(JsonValueKind.String);
    }

    [TestCase(false, "private", "made the page private on")]
    [TestCase(true, "deleted", "deleted the page on")]
    public async Task Get_WhenThePageWasRenamedAfterGoingPrivate_ShouldNotShowTheOwnerTheNewShortName(bool thenDeleted, string why, string words)
    {
        var renamed = $"okapi-{Guid.NewGuid():n}"[..24];
        var (id, page) = await SharedWithHiddenPageAsync("madePrivate", DeckViewerAccess.Read);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Pages.SingleAsync(p => p.Id == page)).ShortName = renamed;
            await db.SaveChangesAsync();
        }
        if (thenDeleted)
        {
            await PageRowSeed.DeletedAsync(Factory, page);
        }

        var view = await ViewAsync(TestUser.Sam, id);
        var joined = await ClientFor(TestUser.Sam).GetStringAsync($"/api/playbooks/{id}/joined");
        var brief = await CallAsync(TestUser.Sam, "get_playbook", $$"""{"playbook":"{{id}}"}""");
        var tools = await CallAsync(TestUser.Sam, "list_playbooks", "{}");

        var part = view.GetProperty("parts")[0];
        Text(part.GetProperty("missing"), "why").ShouldBe(why);
        Text(part, "name").ShouldBe(HIDDEN_NAME);
        part.GetProperty("shortName").ValueKind.ShouldBe(JsonValueKind.Null);
        joined.ShouldContain(words);
        McpWire.TextOf(brief).ShouldContain(words);
        tools.GetRawText().ShouldContain(id);
        foreach (var seen in new[] { view.GetRawText(), joined, brief.GetRawText(), tools.GetRawText() })
        {
            seen.ShouldNotContain(renamed);
            seen.ShouldNotContain("· page ");
        }
    }

    [Test]
    public async Task Update_WhenPrivateAndTheCallerHasAWriteGrant_ShouldBe404()
    {
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        var opened = await ViewAsync(TestUser.Alex, id);
        await TeamSeed.PlaybookLevelAsync(Factory, id, Visibility.Private);

        using var response = await SaveAsync(TestUser.Alex, opened, "Kept out");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        Text(await ViewAsync(TestUser.Sam, id), "name").ShouldBe("Shared playbook");
    }

    [Test]
    public async Task List_WhenOnlyAnOldViewerRowOnAPublicPlaybook_ShouldNotCountAsShared()
    {
        var id = await PlaybookAsync(Visibility.Public);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);

        var list = await ListAsync(TestUser.Alex);

        Ids(list, "public").ShouldContain(id);
        Ids(list, "sharedWithMe").ShouldNotContain(id);
        Text(await ViewAsync(TestUser.Alex, id), "source").ShouldBe("public");
    }

    [TestCase("private")]
    [TestCase("named")]
    public async Task Get_WhenTheOwnerNeverCouldOpenThePage_ShouldNotNameIt(string how)
    {
        var (id, _) = await SharedWithHiddenPageAsync(how, DeckViewerAccess.Read);

        var view = await ViewAsync(TestUser.Sam, id);

        Text(view.GetProperty("parts")[0].GetProperty("missing"), "why").ShouldBe("notShared");
        view.GetRawText().ShouldNotContain(HIDDEN_NAME);
    }

    [Test]
    public async Task Update_WhenAPartIsHidden_ShouldKeepIt()
    {
        var (id, page) = await SharedWithHiddenPageAsync("madePrivate", DeckViewerAccess.Write);
        var opened = await ViewAsync(TestUser.Alex, id);

        using var response = await SaveAsync(TestUser.Alex, opened, "Edited", parts: [PagePart(page), PromptPart()]);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync()).ShouldNotContain(HIDDEN_NAME);
        var owners = (await ViewAsync(TestUser.Sam, id)).GetProperty("parts")[0];
        Text(owners, "pageId").ShouldBe(page);
        Text(owners, "name").ShouldBe(HIDDEN_NAME);
    }

    [Test]
    public async Task Update_WhenAnEditorAddsAPageTheOwnerCantOpen_ShouldNeverNameItToTheOwner()
    {
        var page = await PageAsync(TestUser.Mira, Visibility.Named);
        await TeamSeed.PagePersonAsync(Factory, page, TestUser.Alex.Email);
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        using var saved = await SaveAsync(TestUser.Alex, await ViewAsync(TestUser.Alex, id), "Added", parts: [PagePart(page), PromptPart()]);
        saved.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await saved.Content.ReadAsStringAsync()).ShouldContain(HIDDEN_NAME);

        await PageRowSeed.DeletedAsync(Factory, page);

        var view = await ViewAsync(TestUser.Sam, id);
        Text(view.GetProperty("parts")[0].GetProperty("missing"), "why").ShouldBe("notShared");
        view.GetRawText().ShouldNotContain(HIDDEN_NAME);
    }

    [Test]
    public async Task Duplicate_WhenAPartIsHidden_ShouldCopyItWithoutItsName()
    {
        var (id, page) = await SharedWithHiddenPageAsync("madePrivate", DeckViewerAccess.Read);
        using var response = await ClientFor(TestUser.Alex).PostAsync($"/api/playbooks/{id}/duplicate", null);
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var copy = await response.Content.ReadFromJsonAsync<JsonElement>();
        var part = copy.GetProperty("parts")[0];
        Text(part, "pageId").ShouldBe(page);
        Text(part.GetProperty("missing"), "why").ShouldBe("notShared");

        await PageRowSeed.DeletedAsync(Factory, page);

        (await ViewAsync(TestUser.Alex, Text(copy, "id")!)).GetRawText().ShouldNotContain(HIDDEN_NAME);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Update_WhenAnEditorAddsAPrivatePageToAPublicPlaybook_ShouldRefuse(bool makePagesPublic)
    {
        var page = await PageAsync(TestUser.Alex, Visibility.Private);
        var id = await PlaybookAsync(Visibility.Public);
        await TeamSeed.PlaybookLevelAsync(Factory, id, Visibility.Public, everyoneCanEdit: true);

        using var response = await SaveAsync(TestUser.Alex, await ViewAsync(TestUser.Alex, id), "Mine added", [PagePart(page), PromptPart()], makePagesPublic);
        var tool = await CallAsync(
            TestUser.Alex, "update_playbook",
            $$"""{"playbook":"{{id}}","parts":["{{page}}","prompt"],"makePagesPublic":{{(makePagesPublic ? "true" : "false")}}}""");

        await ShouldRefuseAsync(response, "public_pages_only", PUBLIC_ONLY);
        McpWire.TextOf(tool).ShouldBe($"public_pages_only: {PUBLIC_ONLY}");
        (await VisibilityOfAsync(page)).ShouldBe(Visibility.Private);
        (await ViewAsync(TestUser.Sam, id)).GetProperty("parts").GetArrayLength().ShouldBe(1);
    }

    [Test]
    public async Task Update_WhenTheOwnerAddsSomeoneElsesNamedPageToAPublicPlaybook_ShouldRefuseWithoutTheOffer()
    {
        var page = await PageAsync(TestUser.Mira, Visibility.Named);
        await TeamSeed.PagePersonAsync(Factory, page, TestUser.Sam.Email);
        var id = await PlaybookAsync(Visibility.Public);

        using var response = await SaveAsync(TestUser.Sam, await ViewAsync(TestUser.Sam, id), "Theirs added", [PagePart(page), PromptPart()], makePagesPublic: true);

        await ShouldRefuseAsync(response, "public_pages_only", PUBLIC_ONLY);
        (await VisibilityOfAsync(page)).ShouldBe(Visibility.Named);
    }

    [Test]
    public async Task Update_WhenAnEditorLeavesATemplateTheyCantUse_ShouldKeepIt()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName(), name: "Shared playbook", template: "tpl_NotYoursAtAll", visibility: Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        var opened = await ViewAsync(TestUser.Alex, id);
        opened.GetProperty("template").GetProperty("usable").GetBoolean().ShouldBeFalse();

        using var response = await SaveAsync(TestUser.Alex, opened, "Renamed");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Text((await ViewAsync(TestUser.Sam, id)).GetProperty("template"), "ref").ShouldBe("tpl_NotYoursAtAll");
    }

    [Test]
    public async Task GetPlaybook_WhenShared_ShouldSayWho()
    {
        var id = await PlaybookAsync(Visibility.Named);
        await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync());

        var result = await CallAsync(TestUser.Alex, "get_playbook", $$"""{"playbook":"{{id}}"}""");

        var playbook = result.GetProperty("structuredContent").GetProperty("playbook");
        Text(playbook, "source").ShouldBe("shared");
        Text(playbook, "owner").ShouldBe(TestUser.Sam.Name);
        McpWire.TextOf(result).ShouldContain($"\nBy {TestUser.Sam.Name}, shared with you.\n");
        var entries = (await CallAsync(TestUser.Alex, "list_playbooks", "{}")).GetProperty("structuredContent").GetProperty("playbooks");
        Text(entries.EnumerateArray().Single(e => Text(e, "id") == id), "source").ShouldBe("shared");
    }

    [Test]
    public async Task GetPlaybook_WhenAShortNameIsSharedAndYours_ShouldAnswerCandidates()
    {
        var shortName = ShortName();
        var shared = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, shortName, visibility: Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, shared, TestUser.Alex.Email);
        var mine = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Alex, shortName);

        var result = await CallAsync(TestUser.Alex, "get_playbook", $$"""{"playbook":"{{shortName}}"}""");

        result.GetProperty("structuredContent").GetProperty("candidates").EnumerateArray()
            .Select(c => Text(c, "id")).ShouldBe([shared, mine], ignoreOrder: true);
    }

    private static object PagePart(string id) => new { kind = "page", pageId = id };

    private static object PromptPart() => new { kind = "prompt" };

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();

    private static string[] Ids(JsonElement list, string group) => [.. list.GetProperty(group).EnumerateArray().Select(r => Text(r, "id")!)];

    private static bool IsError(JsonElement result) => result.TryGetProperty("isError", out var flag) && flag.GetBoolean();

    private static string ShortName() => $"shr-{Guid.NewGuid():n}"[..24];

    private Task<string> TeamAsync() => TeamSeed.GroupAsync(Factory, "Payments", TestUser.Alex.Email);

    private Task<string> PlaybookAsync(Visibility level)
        => PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName(), name: "Shared playbook", visibility: level);

    private Task<string> PageAsync(TestUser owner, Visibility level)
        => PageRowSeed.PageAsync(Factory, owner, $"{HIDDEN_SHORT}-{Guid.NewGuid():n}"[..24], name: HIDDEN_NAME, text: HIDDEN_TEXT, visibility: level);

    // A playbook of Sam's shared with Alex, whose first part is Mira's page that Alex can't open. "madePrivate" and "deleted"
    // pages were public when Sam added them; a "private" or "named" one never was, and Sam can't open it either.
    private async Task<(string Id, string Page)> SharedWithHiddenPageAsync(string how, DeckViewerAccess access)
    {
        var wasPublic = how is "madePrivate" or "deleted";
        var level = how == "named" ? Visibility.Named : Visibility.Private;
        var page = await PageAsync(TestUser.Mira, wasPublic ? Visibility.Public : level);
        if (how == "named")
        {
            await TeamSeed.PagePersonAsync(Factory, page, TestUser.Ada.Email);
        }
        var id = await PlaybookAsync(Visibility.Named);
        await PlaybookRowSeed.PartsAsync(Factory, id, new PlaybookSeedPart(page, wasPublic ? HIDDEN_NAME : null), new PlaybookSeedPart(null, null));
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, access);
        if (how == "madePrivate")
        {
            await PageRowSeed.VisibilityAsync(Factory, page, Visibility.Private);
        }
        if (how == "deleted")
        {
            await PageRowSeed.DeletedAsync(Factory, page);
        }
        return (id, page);
    }

    private async Task<JsonElement> ViewAsync(TestUser person, string id) => await ClientFor(person).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");

    private async Task<JsonElement> ListAsync(TestUser person) => await ClientFor(person).GetFromJsonAsync<JsonElement>("/api/playbooks");

    private async Task<JsonElement> RowAsync(TestUser person, string group, string id)
        => (await ListAsync(person)).GetProperty(group).EnumerateArray().Single(r => Text(r, "id") == id);

    // Saves the view a person opened, as the editor does, with a new name.
    private async Task<HttpResponseMessage> SaveAsync(TestUser person, JsonElement view, string name, object[]? parts = null, bool makePagesPublic = false)
    {
        var template = view.GetProperty("template");
        return await ClientFor(person).PutAsJsonAsync($"/api/playbooks/{Text(view, "id")}", new
        {
            name,
            shortName = Text(view, "shortName"),
            purpose = Text(view, "purpose"),
            template = template.ValueKind == JsonValueKind.Null ? null : Text(template, "ref"),
            prompt = Text(view, "prompt"),
            inputs = view.GetProperty("inputs"),
            revision = view.GetProperty("revision").GetInt64(),
            parts,
            makePagesPublic,
        });
    }

    private static async Task ShouldRefuseAsync(HttpResponseMessage response, string code, string? message = null)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Text(body, "error").ShouldBe(code);
        if (message is not null)
        {
            Text(body, "message").ShouldBe(message);
        }
    }

    private async Task<Visibility> VisibilityOfAsync(string pageId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<AppDbContext>().Pages.AsNoTracking().SingleAsync(p => p.Id == pageId)).Visibility;
    }

    private async Task<JsonElement> CallAsync(TestUser person, string tool, string argumentsJson)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person, "Claude");
        return await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, argumentsJson);
    }
}
