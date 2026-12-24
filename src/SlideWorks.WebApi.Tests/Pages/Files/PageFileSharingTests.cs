using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages.Files;

// A shared page's files (C9): they open for exactly the people who can open the page, and an editor's are their own. Grants
// are seeded by row.
[TestFixture]
public class PageFileSharingTests : PageFileTestBase
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    [TestCase(false)]
    [TestCase(true)]
    public async Task File_WhenTheShareEnds_ShouldBeNotFound(bool byTeam)
    {
        var reader = TestUser.NewApproved();
        var page = await NamedPageWithFileAsync();
        var team = byTeam ? await TeamSeed.GroupAsync(Factory, $"Files {Guid.NewGuid():N}", reader.Email) : null;
        if (team is null)
        {
            await TeamSeed.PagePersonAsync(Factory, Id(page), reader.Email);
        }
        else
        {
            await TeamSeed.PageGrantAsync(Factory, Id(page), team);
        }
        using var client = ClientFor(reader);
        (await ContentStatusAsync(client, FileIds(page)[0])).ShouldBe(HttpStatusCode.OK);
        var link = await WithFilesAsync(reader, (files, actor) => files.StartDownloadAsync(actor, FileIds(page)[0]));
        using var curl = Factory.CreateClient();
        (await curl.GetStringAsync(PathOf(link))).ShouldBe("shared bytes");

        if (team is null)
        {
            await TeamSeed.RemovePagePersonAsync(Factory, Id(page), reader.Email);
        }
        else
        {
            await TeamSeed.RemoveMemberAsync(Factory, team, reader.Email);
        }

        (await ContentStatusAsync(client, FileIds(page)[0])).ShouldBe(HttpStatusCode.NotFound);
        using var late = await curl.GetAsync(PathOf(link));
        late.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Upload_WhenAnEditorUploads_ShouldBeTheirs()
    {
        var editor = await SignedInAsync();
        var page = await NamedPageWithFileAsync();
        await TeamSeed.PagePersonAsync(Factory, Id(page), editor.Email, Features.Sharing.DeckViewerAccess.Write);
        using var client = ClientFor(editor);
        var link = await WithFilesAsync(editor, (files, actor) => files.StartUploadAsync(actor, Id(page), "theirs.py"));
        using var curl = Factory.CreateClient();

        using var put = await curl.PutAsync(PathOf(link), new ByteArrayContent([65]));

        put.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = JsonDocument.Parse(await put.Content.ReadAsStringAsync()).RootElement;
        view.GetProperty("changed").GetString().ShouldBe($"just now, {editor.Name} via MCP");
        (await OwnerEmailAsync(Id(view))).ShouldBe(editor.Email);
        // The owner can't attach it for them while it is on no page.
        using var owners = await SaveAsync(Client, page, [.. FileIds(page), Id(view)]);
        owners.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        using var saved = await SaveAsync(client, page, [.. FileIds(page), Id(view)]);
        saved.StatusCode.ShouldBe(HttpStatusCode.OK);
        var after = await GetPageAsync(Client, page);
        FileIds(after).ShouldBe([.. FileIds(page), Id(view)]);
        // Each keeps the other's files in a later save.
        using var again = await SaveAsync(Client, after, FileIds(after));
        again.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Save_WhenAnEditorNamesTheOwnersUnattachedUpload_ShouldRefuse()
    {
        var editor = await SignedInAsync();
        var page = await NamedPageWithFileAsync();
        await TeamSeed.PagePersonAsync(Factory, Id(page), editor.Email, Features.Sharing.DeckViewerAccess.Write);
        var unattached = await UploadIdAsync(Client, "mine.txt");
        using var client = ClientFor(editor);

        using var response = await SaveAsync(client, page, [.. FileIds(page), unattached]);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldSayAsync(response, "file_unknown", "That file isn't yours or is gone. Add it again.");
        (await ContentStatusAsync(client, unattached)).ShouldBe(HttpStatusCode.NotFound);
    }

    // Taken off the list, or only able to view now.
    [TestCase(false)]
    [TestCase(true)]
    public async Task Upload_WhenTheShareEndsBeforeTheUpload_ShouldBeNotFound(bool stillViews)
    {
        var editor = await SignedInAsync();
        var page = await NamedPageWithFileAsync();
        await TeamSeed.PagePersonAsync(Factory, Id(page), editor.Email, Features.Sharing.DeckViewerAccess.Write);
        var link = await WithFilesAsync(editor, (files, actor) => files.StartUploadAsync(actor, Id(page), "late.py"));
        object[] left = stillViews ? [new { email = editor.Email, access = "read" }] : [];
        (await Client.PutAsJsonAsync($"/api/pages/{Id(page)}/sharing", new { level = "named", people = left })).EnsureSuccessStatusCode();
        using var curl = Factory.CreateClient();

        using var put = await curl.PutAsync(PathOf(link), new ByteArrayContent([65]));

        put.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await FilesNamedAsync("late.py")).ShouldBe(0);
    }

    [Test]
    public async Task StartUpload_WhenTheCallerCanOnlyView_ShouldRefuse()
    {
        var reader = await SignedInAsync();
        var page = await NamedPageWithFileAsync();
        await TeamSeed.PagePersonAsync(Factory, Id(page), reader.Email);

        var refused = await Should.ThrowAsync<PageRefusedException>(() => WithFilesAsync(reader, (files, actor) => files.StartUploadAsync(actor, Id(page), "run.py")));

        refused.Code.ShouldBe(PageErrorCodes.NOT_OWNER);
    }

    // An account is made at first sign-in, and the service calls act for one.
    private async Task<TestUser> SignedInAsync()
    {
        var user = TestUser.NewApproved();
        using var client = ClientFor(user);
        (await client.GetAsync("/api/pages")).EnsureSuccessStatusCode();
        return user;
    }

    // A Named page of Sam's with one file and nobody on its list.
    private async Task<JsonElement> NamedPageWithFileAsync()
    {
        var page = await CreatePageAsync(Client, await UploadIdAsync(Client, "a.txt", "shared bytes"));
        await TeamSeed.PageLevelAsync(Factory, Id(page), Visibility.Named);
        return page;
    }

    private async Task<string> OwnerEmailAsync(string fileId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = await db.PageFiles.Where(f => f.Id == fileId).Select(f => f.OwnerId).SingleAsync();
        return await db.Users.Where(u => u.Id == owner).Select(u => u.Email).SingleAsync();
    }

    private async Task<int> FilesNamedAsync(string name)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PageFiles.CountAsync(f => f.Name == name);
    }
}
