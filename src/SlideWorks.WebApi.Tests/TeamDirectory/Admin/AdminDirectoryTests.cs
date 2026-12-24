using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Admin;

// GET /api/admin/directory (C5) with the directory on and no sync command.
[TestFixture]
public class AdminDirectoryTests : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config()) { [DirectorySettings.NAME] = "People finder" };

    private async Task<JsonElement> ViewAsync()
    {
        var view = await Client.GetFromJsonAsync<JsonElement>("/api/admin/directory");
        JsonShape.AssertMatches(view, "admin-directory.json", ScreenShapes.AdminDirectory);
        view.GetProperty("name").GetString().ShouldBe("People finder");
        return view;
    }

    [Test]
    public async Task AdminDirectory_WhenReadInEachState_ShouldMatchItsSample()
    {
        var waiting = await ViewAsync();
        waiting.GetProperty("state").GetString().ShouldBe("waiting");
        waiting.GetProperty("runs").GetArrayLength().ShouldBe(0);
        waiting.GetProperty("lastSynced").ValueKind.ShouldBe(JsonValueKind.Null);
        waiting.GetProperty("nextSync").ValueKind.ShouldBe(JsonValueKind.Null);

        await TeamSeed.GroupAsync(Factory, "Design", "sam@team.example", "alex@team.example");
        await TeamSeed.GroupAsync(Factory, "Platform", "sam@team.example", "mira@team.example");
        var gone = await TeamSeed.GroupAsync(Factory, "Gone", "nobody@team.example");
        await TeamSeed.DeleteGroupAsync(Factory, gone);
        var now = Clock.GetUtcNow();
        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Synced, now.AddHours(-8));
        var ok = await ViewAsync();
        ok.GetProperty("state").GetString().ShouldBe("ok");
        ok.GetProperty("teams").GetInt32().ShouldBe(2);
        ok.GetProperty("people").GetInt32().ShouldBe(3);
        ok.GetProperty("lastSynced").GetString().ShouldBe("8 h ago");
        ok.GetProperty("problem").ValueKind.ShouldBe(JsonValueKind.Null);
        var run = ok.GetProperty("runs")[0];
        run.GetProperty("at").GetString().ShouldBe("8 h ago");
        run.GetProperty("teams").GetString().ShouldBe("No changes");
        run.GetProperty("people").GetString().ShouldBe("No changes");

        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Refused, now.AddHours(-2), "Refused: the script sent no teams. Nothing was changed.");
        var failed = await ViewAsync();
        failed.GetProperty("state").GetString().ShouldBe("failed");
        failed.GetProperty("problem").GetString().ShouldBe("Refused: the script sent no teams. Nothing was changed.");
        failed.GetProperty("lastSynced").GetString().ShouldBe("8 h ago");
        failed.GetProperty("runs")[0].GetProperty("result").GetString().ShouldBe("refused");

        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Running, now);
        var running = await ViewAsync();
        running.GetProperty("state").GetString().ShouldBe("running");
        // A run with no result yet isn't listed.
        running.GetProperty("runs").GetArrayLength().ShouldBe(2);

        for (var i = 1; i <= 10; i++)
        {
            await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Failed, now.AddMinutes(-60 + i), $"Failure {i}.");
        }
        var newest = (await ViewAsync()).GetProperty("runs");
        newest.GetArrayLength().ShouldBe(10);
        newest[0].GetProperty("message").GetString().ShouldBe("Failure 10.");
        newest[9].GetProperty("message").GetString().ShouldBe("Failure 1.");
    }

    [Test]
    public async Task AdminDirectory_WhenReadByAnyoneElse_ShouldRefuse()
    {
        using var sam = ClientFor(TestUser.Sam);
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var forSam = await sam.GetAsync("/api/admin/directory");
        using var forNobody = await anonymous.GetAsync("/api/admin/directory");

        forSam.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        forNobody.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
