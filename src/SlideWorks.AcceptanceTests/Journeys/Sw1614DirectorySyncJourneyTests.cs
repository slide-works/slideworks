using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// A directory sync end to end (SW-1614): the real slideworks-directory-sync script against the running app's listener,
// and what Ada reads on Admin › Team directory. A sync states every team, so each journey sends every team the app
// already holds, others' included, beside its own, and the two never run at once.
[NonParallelizable]
public class Sw1614DirectorySyncJourneyTests : AcceptanceTest
{
    private const int OWN_TEAMS = 6;

    [Test]
    public async Task Admin_WhenTheDirectorySyncs_ShouldSeeWhatEachSyncChanged()
    {
        // Alex and Mira have accounts before any team names them.
        var decks = new DecksPage(Page);
        await SignIn.AsAsync(Page, TestUser.Alex);
        await decks.GotoAsync();
        await Expect(decks.Library).ToBeVisibleAsync();
        await Sessions.SwitchSessionAsync(Page, TestUser.Mira);
        await decks.GotoAsync();
        await Expect(decks.Library).ToBeVisibleAsync();
        await Sessions.SwitchSessionAsync(Page, TestUser.Ada);
        var run = Guid.NewGuid().ToString("N")[..8];
        var others = await TeamsAsync();
        var own = OwnTeams(run);
        own[0].Emails.Add(TestUser.Alex.Email);
        own[^1].Emails.Add(TestUser.Mira.Email);
        var admin = new AdminDirectoryPage(Page);

        await SyncsAsync([.. others, .. own]);

        await admin.GotoAsync();
        await Expect(admin.Status).ToHaveTextAsync("Up to date");
        await Expect(admin.Summary).ToContainTextAsync(new Regex(@"^Last synced .+\."));
        await Expect(admin.Counts).ToHaveTextAsync(await CountsAsync());
        var added = own.Sum(t => t.Emails.Count);
        await Expect(admin.Run.First).ToHaveTextAsync(Row("Synced", $"{OWN_TEAMS} added", $"{added} added"));

        await SyncsAsync([.. others, .. own]);

        await admin.GotoAsync();
        await Expect(admin.Run.First).ToHaveTextAsync(Row("Synced", "No changes", "No changes"));

        var gone = own[^1];
        own.Remove(gone);
        own[0].Emails.Remove(TestUser.Alex.Email);
        await SyncsAsync([.. others, .. own]);

        await admin.GotoAsync();
        await Expect(admin.Run.First).ToHaveTextAsync(Row("Synced", "1 deleted", $"{gone.Emails.Count + 1} removed"));
        await Expect(admin.Counts).ToHaveTextAsync(await CountsAsync());
        var now = await TeamsAsync();
        now.Select(t => t.Id).ShouldContain(own[0].Id);
        now.Select(t => t.Id).ShouldNotContain(gone.Id);
        now.Single(t => t.Id == own[0].Id).Emails.ShouldBe(own[0].Emails, ignoreOrder: true);
        var people = new AdminUsersPage(Page);
        await people.GotoAsync(TestUser.Alex.Email);
        await Expect(people.Row(TestUser.Alex.Email)).ToHaveCountAsync(1);
        await people.GotoAsync(TestUser.Mira.Email);
        await Expect(people.Row(TestUser.Mira.Email)).ToHaveCountAsync(1);
    }

    [Test]
    public async Task Admin_WhenAPullLooksWrong_ShouldSeeWhyAndKeepTheTeams()
    {
        await SignIn.AsAsync(Page, TestUser.Ada);
        List<Team> before = [.. await TeamsAsync(), .. OwnTeams(Guid.NewGuid().ToString("N")[..8])];
        await SyncsAsync(before);
        before = await TeamsAsync();
        var admin = new AdminDirectoryPage(Page);
        await admin.GotoAsync();
        var counts = await CountsAsync();
        await Expect(admin.Counts).ToHaveTextAsync(counts);
        var half = before.Take(before.Count / 2).ToList();
        var whole = Json(before);
        (string Input, int ExitCode, string Result, string Why)[] pulls =
        [
            (Json([]), 2, "Refused", "Refused: the script sent no teams. Nothing was changed."),
            (whole[..(whole.Length / 2)], 1, "Failed", "The script's output wasn't the JSON a sync needs. Nothing was changed."),
            (Json(half), 2, "Refused",
                $"Refused: this sync would delete {before.Count - half.Count} of {before.Count} teams, and the limit is 20%. Nothing was changed."),
        ];

        foreach (var pull in pulls)
        {
            var (exitCode, errors) = await RunToolAsync(pull.Input);
            exitCode.ShouldBe(pull.ExitCode, errors);

            await admin.GotoAsync();
            await Expect(admin.Status).ToHaveTextAsync("Last sync failed");
            await Expect(admin.Problem).ToHaveTextAsync(pull.Why);
            await Expect(admin.Run.First).ToContainTextAsync(pull.Result);
            await Expect(admin.RunMessage.First).ToHaveTextAsync(pull.Why);
            await Expect(admin.Counts).ToHaveTextAsync(counts);
            Json(await TeamsAsync()).ShouldBe(Json(before));
        }
    }

    // A run's row without its time: the result, the teams and the people on teams.
    private static Regex Row(string result, string teams, string people)
        => new($@"{result}\s*{teams}\s*{people}$");

    private static List<Team> OwnTeams(string run)
        => [.. Enumerable.Range(1, OWN_TEAMS).Select(n => new Team($"sw1614-{run}-{n}", $"Team {run} {n}",
            [$"first-{run}-{n}@team.example", $"second-{run}-{n}@team.example"]))];

    // What the card says for what the listener holds now.
    private static async Task<string> CountsAsync()
    {
        var teams = await TeamsAsync();
        var people = teams.SelectMany(t => t.Emails).Distinct().Count();
        return $"{teams.Count} {(teams.Count == 1 ? "team" : "teams")}, {people} {(people == 1 ? "person" : "people")}";
    }

    private static string Json(IReadOnlyList<Team> teams)
        => new JsonObject
        {
            ["groups"] = new JsonArray([.. teams.Select(t => (JsonNode)new JsonObject
            {
                ["id"] = t.Id,
                ["name"] = t.Name,
                ["emails"] = new JsonArray([.. t.Emails.Order(StringComparer.Ordinal).Select(e => (JsonNode)JsonValue.Create(e))]),
            })]),
        }.ToJsonString();

    private static async Task SyncsAsync(IReadOnlyList<Team> teams)
    {
        var (exitCode, errors) = await RunToolAsync(Json(teams));
        exitCode.ShouldBe(0, errors);
    }

    // Every live team the app holds, by the directory's id.
    private static async Task<List<Team>> TeamsAsync()
    {
        using var scim = new ScimClient(new Uri(AcceptanceApp.DirectoryUrl).Port);
        var teams = new List<Team>();
        int total;
        do
        {
            using var response = await scim.GetAsync($"Groups?startIndex={teams.Count + 1}&count=500");
            var list = await ScimClient.ReadAsync(response);
            total = list.GetProperty("totalResults").GetInt32();
            if (total == 0)
            {
                break;
            }
            teams.AddRange(list.GetProperty("Resources").EnumerateArray().Select(g => new Team(
                g.GetProperty("externalId").GetString()!,
                g.GetProperty("displayName").GetString()!,
                [.. g.GetProperty("members").EnumerateArray().Select(m => m.GetProperty("value").GetString()!)])));
        }
        while (teams.Count < total);
        return [.. teams.OrderBy(t => t.Id, StringComparer.Ordinal)];
    }

    // The script as a deployment's command runs it, told where the app's listener is.
    private static async Task<(int ExitCode, string Errors)> RunToolAsync(string input)
    {
        var start = new ProcessStartInfo(ScriptPath()) { RedirectStandardInput = true, RedirectStandardError = true };
        foreach (var name in start.Environment.Keys.Where(k => k.StartsWith("SLIDEWORKS_", StringComparison.Ordinal)).ToList())
        {
            start.Environment.Remove(name);
        }
        start.Environment["SLIDEWORKS_DIRECTORY_URL"] = AcceptanceApp.DirectoryUrl;
        using var process = Process.Start(start)!;
        var errors = process.StandardError.ReadToEndAsync();
        await process.StandardInput.WriteAsync(input);
        process.StandardInput.Close();
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        await process.WaitForExitAsync(limit.Token);
        return (process.ExitCode, await errors);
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

    private sealed record Team(string Id, string Name, List<string> Emails);
}
