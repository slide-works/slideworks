using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// What playbooks and pages answer now that the grant tables and the third level exist, before anything can use either.
[TestFixture]
public class SharingSeamTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    [Test]
    public async Task PlaybookViews_WhenSharedWithPeopleAndTeams_ShouldCountThemForTheOwnerOnly()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "counted", visibility: Visibility.Public);
        var team = await TeamSeed.GroupAsync(Factory, "Counted team", "lena@team.example");
        var gone = await TeamSeed.GroupAsync(Factory, "Gone team");
        await TeamSeed.PlaybookGrantAsync(Factory, id, team);
        await TeamSeed.PlaybookGrantAsync(Factory, id, gone);
        await TeamSeed.DeleteGroupAsync(Factory, gone);
        await TeamSeed.PlaybookPersonAsync(Factory, id, "mira@team.example");
        await TeamSeed.PlaybookPersonAsync(Factory, id, "jo@team.example");
        await TeamSeed.PlaybookPersonAsync(Factory, id, "out@team.example", removed: true);

        var owned = await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        var row = Row(await Client.GetFromJsonAsync<JsonElement>("/api/playbooks"), "mine", id);
        using var alex = ClientFor(TestUser.Alex);
        var read = await alex.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        var listed = await alex.GetFromJsonAsync<JsonElement>("/api/playbooks");

        JsonShape.AssertMatches(owned, PlaybookScreenShapes.EDITOR_FILE, PlaybookScreenShapes.Editor);
        (owned.GetProperty("shared").GetProperty("people").GetInt32(), owned.GetProperty("shared").GetProperty("teams").GetInt32()).ShouldBe((2, 1));
        (owned.GetProperty("source").GetString(), owned.GetProperty("isOwner").GetBoolean(), owned.GetProperty("canEdit").GetBoolean()).ShouldBe(("yours", true, true));
        (row.GetProperty("shared").GetProperty("people").GetInt32(), row.GetProperty("shared").GetProperty("teams").GetInt32()).ShouldBe((2, 1));
        row.GetProperty("canEdit").GetBoolean().ShouldBeTrue();
        read.GetProperty("shared").ValueKind.ShouldBe(JsonValueKind.Null);
        (read.GetProperty("source").GetString(), read.GetProperty("isOwner").GetBoolean(), read.GetProperty("canEdit").GetBoolean()).ShouldBe(("public", false, false));
        var theirs = Row(listed, "public", id);
        theirs.GetProperty("shared").ValueKind.ShouldBe(JsonValueKind.Null);
        (theirs.GetProperty("source").GetString(), theirs.GetProperty("canEdit").GetBoolean()).ShouldBe(("public", false));
        listed.GetProperty("sharedWithMe").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task PageViews_WhenSharedWithPeopleAndTeams_ShouldCountThemForTheOwnerOnly()
    {
        var id = await PageAsync("counted-page");
        var team = await TeamSeed.GroupAsync(Factory, "Page team");
        await TeamSeed.PageGrantAsync(Factory, id, team);
        await TeamSeed.PagePersonAsync(Factory, id, "mira@team.example");
        await TeamSeed.PageLevelAsync(Factory, id, Visibility.Public);

        var owned = await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{id}");
        var list = await Client.GetFromJsonAsync<JsonElement>("/api/pages");
        using var alex = ClientFor(TestUser.Alex);
        var read = await alex.GetFromJsonAsync<JsonElement>($"/api/pages/{id}");

        JsonShape.AssertMatches(owned, PageScreenShapes.EDITOR_FILE, PageScreenShapes.Editor);
        (owned.GetProperty("shared").GetProperty("people").GetInt32(), owned.GetProperty("shared").GetProperty("teams").GetInt32()).ShouldBe((1, 1));
        (owned.GetProperty("source").GetString(), owned.GetProperty("isOwner").GetBoolean()).ShouldBe(("yours", true));
        var row = list.GetProperty("pages").EnumerateArray().Single(p => p.GetProperty("id").GetString() == id);
        (row.GetProperty("shared").GetProperty("teams").GetInt32(), row.GetProperty("canEdit").GetBoolean()).ShouldBe((1, true));
        read.GetProperty("shared").ValueKind.ShouldBe(JsonValueKind.Null);
        (read.GetProperty("source").GetString(), read.GetProperty("isOwner").GetBoolean(), read.GetProperty("canEdit").GetBoolean()).ShouldBe(("public", false, false));
    }

    [Test]
    public async Task Get_WhenOnlyAnOldViewerRowNamesTheCaller_ShouldGiveNoAccess()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "old-viewer");
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.PlaybookViewers.Add(new PlaybookViewer { PlaybookId = id, Email = TestUser.Alex.Email });
            await db.SaveChangesAsync();
        }
        using var alex = ClientFor(TestUser.Alex);

        (await Client.GetAsync($"/api/playbooks/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await alex.GetAsync($"/api/playbooks/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task SetVisibility_WhenNamed_ShouldRefuseOnBothRoutes()
    {
        var playbook = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "not-by-switch");
        var page = await PageAsync("not-by-switch");

        var playbookAnswer = await Client.PutAsJsonAsync($"/api/playbooks/{playbook}/visibility", new { visibility = "named" });
        var pageAnswer = await Client.PutAsJsonAsync($"/api/pages/{page}/visibility", new { visibility = "named", confirm = true });

        playbookAnswer.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        pageAnswer.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{playbook}")).GetProperty("visibility").GetString().ShouldBe("private");
        (await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{page}")).GetProperty("visibility").GetString().ShouldBe("private");
    }

    [Test]
    public async Task SetVisibility_WhenANamedPageGoesPublicWithItsPlaybook_ShouldPublishIt()
    {
        var page = await PageAsync("named-part");
        await TeamSeed.PageLevelAsync(Factory, page, Visibility.Named);
        var created = await Client.PostAsJsonAsync("/api/playbooks", new
        {
            name = "Uses a named page",
            shortName = "uses-named",
            purpose = "Builds a deck.",
            prompt = "",
            inputs = Array.Empty<object>(),
            parts = new[] { new { kind = "page", pageId = page } },
        });
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString();

        var refused = await Client.PutAsJsonAsync($"/api/playbooks/{id}/visibility", new { visibility = "public" });
        var published = await Client.PutAsJsonAsync($"/api/playbooks/{id}/visibility", new { visibility = "public", makePagesPublic = true });

        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        published.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{page}")).GetProperty("visibility").GetString().ShouldBe("public");
    }

    [Test]
    public async Task SetVisibility_WhenANamedPageGoesPrivate_ShouldNotDateTheChange()
    {
        var page = await PageAsync("never-public");
        await TeamSeed.PageLevelAsync(Factory, page, Visibility.Named);

        var answer = await Client.PutAsJsonAsync($"/api/pages/{page}/visibility", new { visibility = "private", confirm = true });

        answer.StatusCode.ShouldBe(HttpStatusCode.OK);
        await using var scope = Factory.Services.CreateAsyncScope();
        var stored = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Pages.AsNoTracking().SingleAsync(p => p.Id == page);
        (stored.Visibility, stored.VisibilityChangedAt).ShouldBe((Visibility.Private, null));
    }

    private async Task<string> PageAsync(string shortName)
    {
        var created = await Client.PostAsJsonAsync("/api/pages", new { name = shortName, shortName, purpose = "A page.", text = "Text." });
        created.StatusCode.ShouldBe(HttpStatusCode.Created);
        return (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    private static JsonElement Row(JsonElement view, string list, string id)
        => view.GetProperty(list).EnumerateArray().Single(p => p.GetProperty("id").GetString() == id);
}
