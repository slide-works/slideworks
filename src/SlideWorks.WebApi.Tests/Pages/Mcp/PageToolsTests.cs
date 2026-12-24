using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Mcp;

// The six page tools (C6) over the raw JSON-RPC wire against FakePages: what each answers, the order of the calls it makes
// and what it hands to the service. The fixture's app and its fake are shared, so a test that sets an answer puts it back.
[TestFixture]
[CancelAfter(60000)]
public class PageToolsTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => FakePages.Register;

    private FakePages Pages => Factory.Services.GetRequiredService<FakePages>();

    private PageEditorView Sample => Pages.Editor;

    [Test]
    public async Task ListPages_WhenCalled_ShouldOmitTextAndPassScopeAndCursor()
    {
        var result = await CallAsync("list_pages", """{"query":"sprint","scope":"public","cursor":"abc"}""");

        var structured = Structured(result);
        structured.EnumerateObject().Select(p => p.Name).ShouldBe(["pages", "nextCursor"]);
        var pages = structured.GetProperty("pages");
        pages.GetArrayLength().ShouldBe(Pages.List.Pages.Count);
        string[] always = ["id", "shortName", "name", "purpose", "visibility", "source", "owner", "length", "usedIn"];
        foreach (var (row, sample) in pages.EnumerateArray().Zip(Pages.List.Pages))
        {
            // A page with no files says nothing about them.
            row.EnumerateObject().Select(q => q.Name).ShouldBe(sample.Files == 0 ? always : [.. always, "files"]);
        }
        structured.GetRawText().ShouldNotContain("Use the ShipLean MCP");
        structured.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);
        Pages.LastScope.ShouldBe(PageScope.Public);
        Pages.LastQuery.ShouldBe("sprint");
        Pages.LastCursor.ShouldBe("abc");
    }

    [Test]
    public async Task ListPages_WhenRowsAreYoursAndOthers_ShouldWordSourceAndOwner()
    {
        var result = await CallAsync("list_pages", "{}");

        var rows = Structured(result).GetProperty("pages").EnumerateArray().ToList();
        var others = Pages.List.Pages.Where(p => p.Owner != null).Select(p => p.Id).ToList();
        foreach (var row in rows)
        {
            var theirs = others.Contains(row.GetProperty("id").GetString()!);
            row.GetProperty("source").GetString().ShouldBe(theirs ? "public" : "yours");
            (row.GetProperty("owner").ValueKind == JsonValueKind.Null).ShouldBe(!theirs);
        }
        rows.Select(r => r.GetProperty("visibility").GetString()).ShouldBeSubsetOf(["private", "public"]);
        Pages.LastScope.ShouldBe(PageScope.All);
    }

    [Test]
    public async Task ListPages_WhenScopeUnknown_ShouldRefuse()
    {
        var result = await CallAsync("list_pages", """{"scope":"everything"}""");

        result.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("The scope is all, yours, shared or public.");
    }

    [Test]
    public async Task GetPage_WhenRead_ShouldPutTextInStructuredContent()
    {
        var result = await CallAsync("get_page", """{"page":"shiplean-sprint-data"}""");

        var page = Structured(result).GetProperty("page");
        page.EnumerateObject().Select(p => p.Name).ShouldBe(["id", "shortName", "name", "purpose", "visibility", "source", "owner", "revision", "text", "url", "files"]);
        page.GetProperty("text").GetString().ShouldBe(Sample.Text);
        page.GetProperty("revision").GetInt64().ShouldBe(Sample.Revision);
        page.GetProperty("source").GetString().ShouldBe("yours");
        page.GetProperty("url").GetString().ShouldEndWith("/playbooks/pages/" + Sample.Id);
        Structured(result).TryGetProperty("candidates", out _).ShouldBeFalse();
        Pages.LastIds["Resolve"].ShouldBe("shiplean-sprint-data");
    }

    [Test]
    public async Task GetPage_WhenPageIsSomeoneElses_ShouldSayPublicAndNameTheOwner()
    {
        var before = Pages.Editor;
        Pages.Editor = before with { Owner = "Mira Okafor", CanEdit = false, Source = "public", IsOwner = false };
        try
        {
            var page = Structured(await CallAsync("get_page", """{"page":"house-deck-rules"}""")).GetProperty("page");

            page.GetProperty("source").GetString().ShouldBe("public");
            page.GetProperty("owner").GetString().ShouldBe("Mira Okafor");
        }
        finally
        {
            Pages.Editor = before;
        }
    }

    [Test]
    public async Task GetPage_WhenShortNameAmbiguous_ShouldAnswerCandidatesOnWire()
    {
        var (mine, theirs) = Candidates();
        var before = Pages.Resolution;
        Pages.Resolution = new PageResolution(null, [mine, theirs]);
        try
        {
            var result = await CallAsync("get_page", """{"page":"sprint-data"}""");

            AssertCandidates(result, mine, theirs, "get_page", "sprint-data");
            Structured(result).EnumerateObject().Select(p => p.Name).ShouldBe(["candidates"]);
        }
        finally
        {
            Pages.Resolution = before;
        }
    }

    [Test]
    public async Task TryPage_WhenRead_ShouldAnswerThePreviewToMake()
    {
        var result = await CallAsync("try_page", """{"page":"shiplean-sprint-data"}""");

        McpWire.TextOf(result).ShouldContain($"## Page\n\n{Sample.Text}\n");
        var structured = Structured(result);
        structured.EnumerateObject().Select(p => p.Name)
            .ShouldBe(["page", "steps", "url", "template", "renderUrl", "expiresInSeconds", "folder", "previewScript", "files"]);
        structured.GetProperty("page").EnumerateObject().Select(p => p.Name).ShouldBe(["id", "shortName", "name", "visibility", "source", "owner", "revision", "length"]);
        structured.GetProperty("page").GetProperty("length").GetInt32().ShouldBe(Sample.Text.Length);
        structured.GetProperty("url").GetString().ShouldEndWith("/playbooks/pages/" + Sample.Id);
        structured.GetProperty("template").GetRawText().ShouldBe("""{"ref":"talk","name":"Talk"}""");
        structured.GetProperty("expiresInSeconds").GetInt32().ShouldBe(3600);
        structured.GetProperty("folder").GetString().ShouldBe("slideworks-previews/shiplean-sprint-data");
        structured.GetRawText().ShouldNotContain("Use the ShipLean MCP");
    }

    [Test]
    public async Task TryPage_WhenShortNameAmbiguous_ShouldAnswerCandidatesOnWire()
    {
        var (mine, theirs) = Candidates();
        var before = Pages.Resolution;
        Pages.Resolution = new PageResolution(null, [mine, theirs]);
        try
        {
            var result = await CallAsync("try_page", """{"page":"sprint-data"}""");

            AssertCandidates(result, mine, theirs, "try_page", "sprint-data");
            Structured(result).EnumerateObject().Select(p => p.Name).ShouldBe(["candidates"]);
        }
        finally
        {
            Pages.Resolution = before;
        }
    }

    [Test]
    public async Task CreatePage_WhenVisibilityLeftOut_ShouldCreatePrivateWithoutChangingVisibility()
    {
        var before = Pages.Calls().Count;

        var result = await CallAsync("create_page", """{"name":"Wire page","shortName":"wire-private","purpose":"Checks it.","text":"Say it."}""");

        var structured = Structured(result);
        structured.EnumerateObject().Select(p => p.Name).ShouldBe(["page", "revision", "url"]);
        structured.GetProperty("page").EnumerateObject().Select(p => p.Name).ShouldBe(["id", "shortName", "name", "visibility"]);
        structured.GetProperty("revision").GetInt64().ShouldBe(Sample.Revision);
        Pages.Calls().Skip(before).ShouldBe(["Create wire-private"]);
        Pages.LastWrite.ShouldBe(new PageWrite("Wire page", "wire-private", "Checks it.", "Say it."));
    }

    [Test]
    public async Task CreatePage_WhenVisibilityPublic_ShouldCreateThenSetPublic()
    {
        var before = Pages.Calls().Count;
        var answer = Pages.VisibilityAnswer;
        Pages.VisibilityAnswer = answer with { Visibility = Visibility.Public };
        try
        {
            var result = await CallAsync("create_page", """{"name":"Wire page","shortName":"wire-public","purpose":"Checks it.","text":"Say it.","visibility":"public"}""");

            Structured(result).GetProperty("page").GetProperty("visibility").GetString().ShouldBe("public");
            Pages.Calls().Skip(before).ShouldBe(["Create wire-public", $"SetVisibility {Sample.Id}"]);
            Pages.LastVisibility.ShouldBe(Visibility.Public);
            Pages.LastConfirm.ShouldBe(true);
        }
        finally
        {
            Pages.VisibilityAnswer = answer;
        }
    }

    [Test]
    public async Task CreatePage_WhenVisibilityUnknown_ShouldRefuseAndWriteNothing()
    {
        var before = Pages.Calls().Count;

        var result = await CallAsync("create_page", """{"name":"Wire page","shortName":"wire-bad","purpose":"Checks it.","text":"Say it.","visibility":"link"}""");

        result.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("visibility: must be private or public");
        Pages.Calls().Count.ShouldBe(before);
    }

    [Test]
    public async Task UpdatePage_WhenVisibilityPrivate_ShouldConfirmAndReturnMissingIn()
    {
        var before = Pages.Calls().Count;

        var result = await CallAsync("update_page", """{"page":"shiplean-sprint-data","text":"New text.","visibility":"private","revision":4}""");

        var structured = Structured(result);
        structured.EnumerateObject().Select(p => p.Name).ShouldBe(["page", "revision", "url", "missingIn", "playbooksMadePrivate"]);
        structured.GetProperty("page").GetProperty("visibility").GetString().ShouldBe("private");
        structured.GetProperty("missingIn").GetInt32().ShouldBe(Pages.VisibilityAnswer.OthersLosing);
        var made = structured.GetProperty("playbooksMadePrivate");
        made.GetArrayLength().ShouldBe(1);
        made[0].GetProperty("id").GetString().ShouldBe(Pages.VisibilityAnswer.PlaybooksMadePrivate[0].Id);
        made[0].GetProperty("name").GetString().ShouldBe(Pages.VisibilityAnswer.PlaybooksMadePrivate[0].Name);
        Pages.Calls().Skip(before).ShouldBe([$"Resolve shiplean-sprint-data", $"Update {Sample.Id}", $"SetVisibility {Sample.Id}"]);
        Pages.LastPatch.ShouldBe(new PagePatch(null, null, null, "New text."));
        Pages.LastRevision.ShouldBe(4);
        Pages.LastVisibility.ShouldBe(Visibility.Private);
        Pages.LastConfirm.ShouldBe(true);
    }

    [Test]
    public async Task UpdatePage_WhenOnlyVisibilityPublic_ShouldNotUpdateFieldsAndReportNoLoss()
    {
        var before = Pages.Calls().Count;
        var answer = Pages.VisibilityAnswer;
        Pages.VisibilityAnswer = answer with { Visibility = Visibility.Public };
        try
        {
            var result = await CallAsync("update_page", """{"page":"shiplean-sprint-data","visibility":"public"}""");

            var structured = Structured(result);
            structured.GetProperty("page").GetProperty("visibility").GetString().ShouldBe("public");
            structured.GetProperty("missingIn").GetInt32().ShouldBe(0);
            structured.GetProperty("playbooksMadePrivate").GetArrayLength().ShouldBe(0);
            Pages.Calls().Skip(before).ShouldBe(["Resolve shiplean-sprint-data", $"SetVisibility {Sample.Id}"]);
        }
        finally
        {
            Pages.VisibilityAnswer = answer;
        }
    }

    [TestCase("""{"page":"shiplean-sprint-data"}""")]
    [TestCase("""{"page":"shiplean-sprint-data","revision":4}""")]
    public async Task UpdatePage_WhenNoFieldOrVisibilityGiven_ShouldCallNeitherUpdateNorSetVisibility(string arguments)
    {
        var before = Pages.Calls().Count;

        var result = await CallAsync("update_page", arguments);

        var structured = Structured(result);
        structured.GetProperty("page").GetProperty("id").GetString().ShouldBe(Sample.Id);
        structured.GetProperty("missingIn").GetInt32().ShouldBe(0);
        structured.GetProperty("playbooksMadePrivate").GetArrayLength().ShouldBe(0);
        Pages.Calls().Skip(before).ShouldBe(["Resolve shiplean-sprint-data"]);
    }

    [Test]
    public async Task UpdatePage_WhenVisibilityOnlyIsRefused_ShouldAnswerTheServerWordsWithoutWasSaved()
    {
        Pages.SetVisibilityFailure = new PageRefusedException(PageErrorCodes.NOT_OWNER, null, "Only the owner can change this page. Duplicate it to make your own copy.");
        try
        {
            var result = await CallAsync("update_page", """{"page":"shiplean-sprint-data","visibility":"public"}""");

            result.GetProperty("isError").GetBoolean().ShouldBeTrue();
            McpWire.TextOf(result).ShouldBe("not_owner: Only the owner can change this page. Duplicate it to make your own copy.");
        }
        finally
        {
            Pages.SetVisibilityFailure = null;
        }
    }

    [Test]
    public async Task UpdatePage_WhenVisibilityFailsAfterFieldsSaved_ShouldSayThePageWasSaved()
    {
        var before = Pages.Calls().Count;
        Pages.SetVisibilityFailure = new InvalidOperationException("the database went away");
        try
        {
            var result = await CallAsync("update_page", """{"page":"shiplean-sprint-data","text":"New text.","visibility":"private"}""");

            result.GetProperty("isError").GetBoolean().ShouldBeTrue();
            McpWire.TextOf(result).ShouldBe("The page was saved, but changing who can see it failed: the database went away");
            Pages.Calls().Skip(before).ShouldBe(["Resolve shiplean-sprint-data", $"Update {Sample.Id}"]);
        }
        finally
        {
            Pages.SetVisibilityFailure = null;
        }
    }

    [Test]
    public async Task CreatePage_WhenVisibilityFailsAfterCreate_ShouldSayThePageWasSaved()
    {
        Pages.SetVisibilityFailure = new InvalidOperationException("the database went away");
        try
        {
            var result = await CallAsync("create_page", """{"name":"Wire page","shortName":"wire-split","purpose":"Checks it.","text":"Say it.","visibility":"public"}""");

            result.GetProperty("isError").GetBoolean().ShouldBeTrue();
            McpWire.TextOf(result).ShouldBe("The page was saved, but changing who can see it failed: the database went away");
        }
        finally
        {
            Pages.SetVisibilityFailure = null;
        }
    }

    [Test]
    public async Task CreatePage_WhenCreateIsRefused_ShouldAnswerTheServerWordsAndNotSetVisibility()
    {
        var before = Pages.Calls().Count;
        Pages.Refuse(new PageRefusedException(PageErrorCodes.SHORT_NAME_TAKEN, "shortName", "You already have a page called wire-dup."));
        try
        {
            var result = await CallAsync("create_page", """{"name":"Wire page","shortName":"wire-dup","purpose":"Checks it.","text":"Say it.","visibility":"public"}""");

            McpWire.TextOf(result).ShouldBe("short_name_taken (shortName): You already have a page called wire-dup.");
        }
        finally
        {
            Pages.Refuse(null);
        }
        Pages.Calls().Count.ShouldBe(before);
    }

    [Test]
    public async Task UpdatePage_WhenRevisionLeftOut_ShouldHandNullRevision()
    {
        var result = await CallAsync("update_page", """{"page":"shiplean-sprint-data","purpose":"Changed."}""");

        Structured(result).GetProperty("missingIn").GetInt32().ShouldBe(0);
        Pages.LastRevision.ShouldBeNull();
        Pages.LastPatch.ShouldBe(new PagePatch(null, null, "Changed.", null));
    }

    [Test]
    public async Task UpdatePage_WhenShortNameAmbiguous_ShouldRefuseWithCandidates()
    {
        var (mine, theirs) = Candidates();
        var before = Pages.Resolution;
        var calls = Pages.Calls().Count;
        Pages.Resolution = new PageResolution(null, [mine, theirs]);
        try
        {
            var result = await CallAsync("update_page", """{"page":"sprint-data","text":"x"}""");

            result.GetProperty("isError").GetBoolean().ShouldBeTrue();
            var text = McpWire.TextOf(result);
            text.ShouldContain("More than one page is called 'sprint-data'. Ask the person which one they mean, then call update_page with its id.");
            text.ShouldContain($"- {mine.Id}: {mine.Name} (yours)");
            text.ShouldContain($"- {theirs.Id}: {theirs.Name} (by {theirs.Owner})");
            Pages.Calls().Skip(calls).ShouldBe(["Resolve sprint-data"]);
        }
        finally
        {
            Pages.Resolution = before;
        }
    }

    [Test]
    public async Task UpdatePage_WhenRevisionStale_ShouldRefuseWithServerWords()
    {
        Pages.Refuse(new PageRefusedException(PageErrorCodes.REVISION_STALE, null, "This page changed after you opened it."));
        try
        {
            var result = await CallAsync("update_page", """{"page":"shiplean-sprint-data","text":"x","revision":1}""");

            result.GetProperty("isError").GetBoolean().ShouldBeTrue();
            McpWire.TextOf(result).ShouldBe("revision_stale: This page changed after you opened it.");
        }
        finally
        {
            Pages.Refuse(null);
        }
    }

    [Test]
    public async Task DeletePage_WhenCalled_ShouldReturnMissingIn()
    {
        var before = Pages.Calls().Count;

        var result = await CallAsync("delete_page", """{"page":"shiplean-sprint-data"}""");

        var structured = Structured(result);
        structured.EnumerateObject().Select(p => p.Name).ShouldBe(["deleted", "missingIn"]);
        structured.GetProperty("deleted").GetBoolean().ShouldBeTrue();
        structured.GetProperty("missingIn").GetInt32().ShouldBe(Pages.MissingIn);
        Pages.Calls().Skip(before).ShouldBe(["Resolve shiplean-sprint-data", $"Delete {Sample.Id}"]);
    }

    [Test]
    public async Task DeletePage_WhenShortNameAmbiguous_ShouldRefuseWithCandidatesAndDeleteNothing()
    {
        var (mine, theirs) = Candidates();
        var before = Pages.Resolution;
        var calls = Pages.Calls().Count;
        Pages.Resolution = new PageResolution(null, [mine, theirs]);
        try
        {
            var result = await CallAsync("delete_page", """{"page":"sprint-data"}""");

            result.GetProperty("isError").GetBoolean().ShouldBeTrue();
            McpWire.TextOf(result).ShouldContain("then call delete_page with its id.");
            Pages.Calls().Skip(calls).ShouldBe(["Resolve sprint-data"]);
        }
        finally
        {
            Pages.Resolution = before;
        }
    }

    private (PageRowView Mine, PageRowView Theirs) Candidates()
    {
        var mine = Pages.List.Pages.First(p => p.Owner == null);
        var theirs = Pages.List.Pages.First(p => p.Owner != null);
        return (mine, theirs);
    }

    private static void AssertCandidates(JsonElement result, PageRowView mine, PageRowView theirs, string tool, string asked)
    {
        var candidates = Structured(result).GetProperty("candidates");
        candidates.GetArrayLength().ShouldBe(2);
        candidates[0].EnumerateObject().Select(p => p.Name).ShouldBe(["id", "name", "owner"]);
        candidates[0].GetProperty("id").GetString().ShouldBe(mine.Id);
        candidates[0].GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
        candidates[1].GetProperty("owner").GetString().ShouldBe(theirs.Owner);
        McpWire.TextOf(result).ShouldBe(
            $"More than one page is called '{asked}'. Ask the person which one they mean, then call {tool} with its id.\n\n- {mine.Id}: {mine.Name} (yours)\n- {theirs.Id}: {theirs.Name} (by {theirs.Owner})");
    }

    private async Task<JsonElement> CallAsync(string tool, string argumentsJson)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        return await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, argumentsJson);
    }

    private static JsonElement Structured(JsonElement result)
    {
        (result.TryGetProperty("isError", out var flag) && flag.GetBoolean()).ShouldBeFalse(result.GetRawText());
        return result.GetProperty("structuredContent");
    }
}
