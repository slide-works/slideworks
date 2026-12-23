using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Files;

// Files saved with their page, who can open them, duplicates and counts (C1). Sam owns, Alex is another approved person.
[TestFixture]
public class PageFileSaveTests : PageFileTestBase
{
    private const string UNKNOWN = "That file isn't yours or is gone. Add it again.";

    [Test]
    public async Task Update_WhenTheFileListChanges_ShouldSaveTextAndFilesInOneRevision()
    {
        var a = await UploadIdAsync(Client, "a.py");
        var b = await UploadIdAsync(Client, "b.csv");
        var page = await CreatePageAsync(Client, a);

        using var save = await SaveAsync(Client, page, [b, a], text: "New text.");
        var saved = await save.Content.ReadFromJsonAsync<JsonElement>();
        using var keep = await SaveAsync(Client, saved, files: null, text: "Newer text.");
        var kept = await keep.Content.ReadFromJsonAsync<JsonElement>();

        FileIds(page).ShouldBe([a]);
        saved.GetProperty("revision").GetInt64().ShouldBe(2);
        saved.GetProperty("text").GetString().ShouldBe("New text.");
        FileIds(saved).ShouldBe([b, a]);
        kept.GetProperty("revision").GetInt64().ShouldBe(3);
        FileIds(kept).ShouldBe([b, a]);
    }

    [Test]
    public async Task Update_WhenTheRevisionIsStale_ShouldChangeNeitherTextNorFiles()
    {
        var a = await UploadIdAsync(Client, "a.py");
        var b = await UploadIdAsync(Client, "b.csv");
        var page = await CreatePageAsync(Client, a);

        using var save = await SaveAsync(Client, page, [b], revision: 9, text: "Lost.");

        save.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var now = await GetPageAsync(Client, page);
        now.GetProperty("text").GetString().ShouldBe("Run it.");
        FileIds(now).ShouldBe([a]);
    }

    [Test]
    public async Task Update_WhenAFileIsLeftOut_ShouldStopOpeningIt()
    {
        var a = await UploadIdAsync(Client, "a.py");
        var page = await CreatePageAsync(Client, a);
        var link = await WithFilesAsync(TestUser.Sam, (files, actor) => files.StartDownloadAsync(actor, a));
        using var curl = Factory.CreateClient();
        using var before = await curl.GetAsync(PathOf(link));

        using var save = await SaveAsync(Client, page, []);
        using var after = await curl.GetAsync(PathOf(link));

        before.StatusCode.ShouldBe(HttpStatusCode.OK);
        save.StatusCode.ShouldBe(HttpStatusCode.OK);
        after.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ContentStatusAsync(Client, a)).ShouldBe(HttpStatusCode.NotFound);
        using var again = await SaveAsync(Client, await GetPageAsync(Client, page), [a]);
        await ShouldSayAsync(again, "file_unknown", UNKNOWN);
    }

    [Test]
    public async Task Update_WhenAFileIsNotOneTheActorCanAdd_ShouldRefuseAndWriteNothing()
    {
        using var alex = ClientFor(TestUser.Alex);
        var theirs = await UploadIdAsync(alex, "theirs.py");
        var elsewhere = await UploadIdAsync(Client, "elsewhere.py");
        await CreatePageAsync(Client, elsewhere);
        var page = await CreatePageAsync(Client);

        foreach (var id in new[] { theirs, elsewhere, "pf_nothinghere1" })
        {
            using var save = await SaveAsync(Client, page, [id], text: "Lost.");

            save.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            await ShouldSayAsync(save, "file_unknown", UNKNOWN);
        }
        var now = await GetPageAsync(Client, page);
        now.GetProperty("text").GetString().ShouldBe("Run it.");
        now.GetProperty("revision").GetInt64().ShouldBe(1);
        (await ContentStatusAsync(alex, theirs)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Update_WhenTwoFilesShareAName_ShouldRefuseIgnoringCase()
    {
        var lower = await UploadIdAsync(Client, "data.csv");
        var upper = await UploadIdAsync(Client, "DATA.csv");
        var page = await CreatePageAsync(Client, lower);

        using var save = await SaveAsync(Client, page, [lower, upper]);
        using var swap = await SaveAsync(Client, page, [upper]);

        await ShouldSayAsync(save, "file_name_taken", "This page already has a file called data.csv.");
        // Replacing a file keeps its name: the old one is left out.
        swap.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Create_WhenOverTenFiles_ShouldRefuseAndMakeNoPage()
    {
        var ids = new List<string>();
        for (var i = 0; i < 11; i++)
        {
            ids.Add(await UploadIdAsync(Client, $"file{i}.txt"));
        }
        var shortName = Short();

        using var response = await Client.PostAsJsonAsync("/api/pages", Form(shortName, [.. ids]));
        using var ten = await Client.PostAsJsonAsync("/api/pages", Form(shortName, [.. ids.Take(10)]));

        await ShouldSayAsync(response, "too_many_files", "A page holds at most 10 files.");
        ten.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Update_WhenTwoSavesClaimOneUpload_ShouldGiveItToOne()
    {
        var file = await UploadIdAsync(Client, "once.py");
        var first = await CreatePageAsync(Client);
        var second = await CreatePageAsync(Client);

        var saves = await Task.WhenAll(SaveAsync(Client, first, [file]), SaveAsync(Client, second, [file]));

        saves.Select(s => s.StatusCode).Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.BadRequest]);
        var held = FileIds(await GetPageAsync(Client, first)).Concat(FileIds(await GetPageAsync(Client, second)));
        held.ShouldBe([file]);
    }

    [Test]
    public async Task Content_WhenThePageGoesPrivateOrIsDeleted_ShouldBeNotFoundForOthers()
    {
        using var alex = ClientFor(TestUser.Alex);
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var curl = Factory.CreateClient();
        var file = await UploadIdAsync(Client, "shared.py");
        var unattached = await ContentStatusAsync(alex, file);
        var own = await ContentStatusAsync(Client, file);
        var page = await CreatePageAsync(Client, file);
        var whilePrivate = await ContentStatusAsync(alex, file);
        await SetVisibilityAsync(Client, page, "public");
        var whilePublic = await ContentStatusAsync(alex, file);
        var signedOut = await ContentStatusAsync(anonymous, file);
        var link = await WithFilesAsync(TestUser.Alex, (files, actor) => files.StartDownloadAsync(actor, file));
        using var linkPublic = await curl.GetAsync(PathOf(link));

        await SetVisibilityAsync(Client, page, "private");
        using var linkPrivate = await curl.GetAsync(PathOf(link));
        var afterPrivate = await ContentStatusAsync(alex, file);
        await SetVisibilityAsync(Client, page, "public");
        using var delete = await Client.DeleteAsync($"/api/pages/{Id(page)}");

        unattached.ShouldBe(HttpStatusCode.NotFound);
        own.ShouldBe(HttpStatusCode.OK);
        whilePrivate.ShouldBe(HttpStatusCode.NotFound);
        whilePublic.ShouldBe(HttpStatusCode.OK);
        signedOut.ShouldBe(HttpStatusCode.Unauthorized);
        linkPublic.StatusCode.ShouldBe(HttpStatusCode.OK);
        linkPrivate.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        afterPrivate.ShouldBe(HttpStatusCode.NotFound);
        (await ContentStatusAsync(alex, file)).ShouldBe(HttpStatusCode.NotFound);
        (await ContentStatusAsync(Client, file)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Duplicate_WhenThePageHasFiles_ShouldCopyThem()
    {
        using var alex = ClientFor(TestUser.Alex);
        var page = await CreatePageAsync(Client, await UploadIdAsync(Client, "a.py", "first"), await UploadIdAsync(Client, "b.py", "second"));
        await SetVisibilityAsync(Client, page, "public");

        using var response = await alex.PostAsync($"/api/pages/{Id(page)}/duplicate", content: null);
        var copy = await response.Content.ReadFromJsonAsync<JsonElement>();
        using var delete = await Client.DeleteAsync($"/api/pages/{Id(page)}");

        delete.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        FileIds(copy).Intersect(FileIds(page)).ShouldBeEmpty();
        copy.GetProperty("files").EnumerateArray().Select(f => f.GetProperty("name").GetString()).ShouldBe(["a.py", "b.py"]);
        copy.GetProperty("files")[0].GetProperty("changed").GetString().ShouldBe($"just now, {TestUser.Alex.Name} via the web");
        (await alex.GetStringAsync($"/api/page-files/{FileIds(copy)[0]}/content")).ShouldBe("first");
        (await alex.GetStringAsync($"/api/page-files/{FileIds(copy)[1]}/content")).ShouldBe("second");
    }

    [Test]
    public async Task Counts_WhenAPageHasFiles_ShouldShowOnThePagesListAndPlaybooks()
    {
        using var alex = ClientFor(TestUser.Alex);
        var mine = await CreatePageAsync(Client, await UploadIdAsync(Client, "a.py"), await UploadIdAsync(Client, "b.py"));
        var bare = await CreatePageAsync(Client);
        var theirs = await CreatePageAsync(alex, await UploadIdAsync(alex, "c.py"));
        await SetVisibilityAsync(alex, theirs, "public");
        Clock.Advance(TimeSpan.FromDays(3));
        var parts = new[] { mine, mine, bare, theirs }.Select(p => new { kind = "page", pageId = Id(p) }).ToArray();
        using var created = await Client.PostAsJsonAsync(
            "/api/playbooks", new { name = "Counted", shortName = Short(), purpose = "Counts files", prompt = "", inputs = Array.Empty<object>(), parts });
        created.StatusCode.ShouldBe(HttpStatusCode.Created);
        var playbook = await created.Content.ReadFromJsonAsync<JsonElement>();

        var rows = (await Client.GetFromJsonAsync<JsonElement>("/api/pages?scope=yours")).GetProperty("pages").EnumerateArray().ToList();
        var before = await RowAsync(Id(playbook));
        await SetVisibilityAsync(alex, theirs, "private");
        var after = await RowAsync(Id(playbook));
        var views = (await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{Id(playbook)}")).GetProperty("parts").EnumerateArray().ToList();

        rows.Single(r => Id(r) == Id(mine)).GetProperty("files").GetInt32().ShouldBe(2);
        rows.Single(r => Id(r) == Id(bare)).GetProperty("files").GetInt32().ShouldBe(0);
        playbook.GetProperty("parts").EnumerateArray().Select(p => p.GetProperty("files").GetRawText()).ShouldBe(["2", "2", "0", "1"]);
        playbook.GetProperty("parts")[0].GetProperty("filesChanged").GetString().ShouldNotBeNullOrEmpty();
        playbook.GetProperty("parts")[2].GetProperty("filesChanged").ValueKind.ShouldBe(JsonValueKind.Null);
        before.GetProperty("parts").GetProperty("files").GetInt32().ShouldBe(5);
        after.GetProperty("parts").GetProperty("files").GetInt32().ShouldBe(4);
        views[3].GetProperty("files").ValueKind.ShouldBe(JsonValueKind.Null);
        views[3].GetProperty("filesChanged").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    private async Task<JsonElement> RowAsync(string playbookId)
        => (await Client.GetFromJsonAsync<JsonElement>("/api/playbooks")).GetProperty("mine").EnumerateArray().Single(r => Id(r) == playbookId);
}
