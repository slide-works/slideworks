using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;
using SlideWorks.WebApi.Tests.TeamDirectory.Runs;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// The real sync script against the real listener: every write it makes (C3, C6) and the report it sends back (C5).
[TestFixture]
public class SyncToolPairTests : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    private int Port => Factory.Services.GetRequiredService<DirectorySettings>().Port!.Value;

    [Test]
    public async Task Sync_WhenTheListChanges_ShouldCreateUpdateDeleteAndReviveTheTeams()
    {
        // POST: names are trimmed, and addresses lower-cased beyond ASCII, as the server stores them.
        await SyncsAsync("""
            {"groups":[
              {"id":"t-1","name":" Design \"A\" ","emails":["SAM@Team.example","alex@team.example","JOSÉ@team.example","sam@team.example"]},
              {"id":"t-2","name":"Platform","emails":["mira@team.example"]}]}
            """, "2 added", "4 added");
        var created = await TeamsAsync();
        created.Keys.ShouldBe(["t-1", "t-2"], ignoreOrder: true);
        created["t-1"].Name.ShouldBe("Design \"A\"");
        created["t-1"].Members.ShouldBe(["alex@team.example", "josé@team.example", "sam@team.example"], ignoreOrder: true);

        // PUT: a new name and different people on one team, and nobody left on the other.
        const string CHANGED = """
            {"groups":[
              {"id":"t-1","name":"Product design","emails":["sam@team.example","josé@team.example","robin@team.example"]},
              {"id":"t-2","name":"Platform","emails":[]}]}
            """;
        await SyncsAsync(CHANGED, "1 renamed", "1 added, 2 removed");
        var changed = await TeamsAsync();
        changed["t-1"].Id.ShouldBe(created["t-1"].Id);
        changed["t-1"].Name.ShouldBe("Product design");
        changed["t-1"].Members.ShouldBe(["josé@team.example", "robin@team.example", "sam@team.example"], ignoreOrder: true);
        changed["t-2"].Members.ShouldBeEmpty();

        // The same list again writes nothing.
        await SyncsAsync(CHANGED, "No changes", "No changes");

        // DELETE, and the refusal before it: half the teams is over the limit until it is raised.
        const string WITHOUT_DESIGN = """{"groups":[{"id":"t-2","name":"Platform","emails":["mira@team.example"]}]}""";
        var refused = await RunAsync(WITHOUT_DESIGN);
        refused.ExitCode.ShouldBe(2, refused.Errors);
        (await TeamsAsync()).Count.ShouldBe(2);
        var view = await ViewAsync();
        view.GetProperty("state").GetString().ShouldBe("failed");
        view.GetProperty("problem").GetString().ShouldBe("Refused: this sync would delete 1 of 2 teams, and the limit is 20%. Nothing was changed.");
        await SyncsAsync(WITHOUT_DESIGN, "1 deleted", "1 added, 3 removed", "--max-delete-percent", "50");
        (await TeamsAsync()).Keys.ShouldBe(["t-2"]);

        // POST with a deleted team's id brings the same team back.
        await SyncsAsync("""
            {"groups":[
              {"id":"t-1","name":"Design","emails":["sam@team.example"]},
              {"id":"t-2","name":"Platform","emails":["mira@team.example"]}]}
            """, "1 added", "1 added");
        var revived = await TeamsAsync();
        revived["t-1"].Id.ShouldBe(created["t-1"].Id);
        revived["t-1"].Members.ShouldBe(["sam@team.example"]);
    }

    [Test]
    public async Task Run_WhenTheScheduledCommandPipesAFileIntoTheTool_ShouldSyncAndFinishThatRun()
    {
        var folder = Directory.CreateTempSubdirectory("sync-pair-").FullName;
        try
        {
            var list = Path.Combine(folder, "teams.json");
            await File.WriteAllTextAsync(list, """{"groups":[{"id":"t-9","name":"Research","emails":["sam@team.example","mira@team.example"]}]}""");
            var clock = new FakeTimeProvider(Clock.GetUtcNow());

            await using var host = new SyncHost(clock, config: new() { [DirectorySettings.SYNC_COMMAND] = $"cat '{list}' | '{ScriptPath()}'" }, realProcess: true);
            await Bounded.AwaitAsync(host.Log.Messages.WhenAsync(lines => lines.Any(l => l.Contains(" is over", StringComparison.Ordinal)
                || l.Contains(" failed: ", StringComparison.Ordinal))), "The scheduled sync");

            var view = await host.ViewAsync();
            view.GetProperty("state").GetString().ShouldBe("ok", string.Join('\n', host.Stderr.Messages.Items));
            view.GetProperty("teams").GetInt32().ShouldBe(1);
            view.GetProperty("people").GetInt32().ShouldBe(2);
            // One run: the report finished the run the schedule started, rather than adding another.
            var run = view.GetProperty("runs").EnumerateArray().ShouldHaveSingleItem();
            run.GetProperty("teams").GetString().ShouldBe("1 added");
            run.GetProperty("people").GetString().ShouldBe("2 added");
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    // A run by hand that syncs, and what the admin then reads about it.
    private async Task SyncsAsync(string list, string teams, string people, params string[] arguments)
    {
        var outcome = await RunAsync(list, arguments);
        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        var view = await ViewAsync();
        view.GetProperty("state").GetString().ShouldBe("ok");
        var run = view.GetProperty("runs")[0];
        run.GetProperty("result").GetString().ShouldBe("synced");
        run.GetProperty("teams").GetString().ShouldBe(teams);
        run.GetProperty("people").GetString().ShouldBe(people);
    }

    private async Task<(int ExitCode, string Errors)> RunAsync(string list, params string[] arguments)
    {
        // Runs finish in order, so the newest is the first listed.
        Clock.Advance(TimeSpan.FromSeconds(1));
        var start = new ProcessStartInfo(ScriptPath(), arguments) { RedirectStandardInput = true, RedirectStandardError = true };
        foreach (var name in start.Environment.Keys.Where(k => k.StartsWith("SLIDEWORKS_", StringComparison.Ordinal)).ToList())
        {
            start.Environment.Remove(name);
        }
        // As by hand in the container: found by the port, with no run id.
        start.Environment[DirectorySettings.PORT] = $"{Port}";
        using var process = Process.Start(start)!;
        var errors = process.StandardError.ReadToEndAsync();
        await process.StandardInput.WriteAsync(list);
        process.StandardInput.Close();
        await Bounded.AwaitAsync(process.WaitForExitAsync(), "The sync tool");
        return (process.ExitCode, await errors);
    }

    private Task<JsonElement> ViewAsync() => Client.GetFromJsonAsync<JsonElement>("/api/admin/directory");

    // The live teams by the directory's id.
    private async Task<Dictionary<string, (string Id, string Name, string[] Members)>> TeamsAsync()
    {
        using var scim = new ScimClient(Port);
        using var response = await scim.GetAsync("Groups");
        var list = await ScimClient.ReadAsync(response);
        return list.GetProperty("Resources").EnumerateArray().ToDictionary(
            g => g.GetProperty("externalId").GetString()!,
            g => (g.GetProperty("id").GetString()!, g.GetProperty("displayName").GetString()!,
                g.GetProperty("members").EnumerateArray().Select(m => m.GetProperty("value").GetString()!).ToArray()));
    }

    private static string ScriptPath()
    {
        for (var folder = new DirectoryInfo(TestContext.CurrentContext.TestDirectory); folder != null; folder = folder.Parent)
        {
            var script = Path.Combine(folder.FullName, "directory-sync", "slideworks-directory-sync");
            if (File.Exists(script))
            {
                return script;
            }
        }
        throw new FileNotFoundException("directory-sync/slideworks-directory-sync isn't above the test folder.");
    }
}
