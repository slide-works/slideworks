using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using ShipLean.Backups;
using SlideWorks.WebApi.Tests.Backups.Admin;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups.Mcp;

// backup_status and run_backup, called by an agent over MCP, beside the page's own answer for the same host.
[TestFixture]
[CancelAfter(180000)]
public class BackupToolTests : AdminBackupsFixture
{
    private const string ADMIN_ONLY = "Only an admin's agent can see or start backups.";

    private Task<McpTestClient> AgentAsync(TestUser user) => McpTestClient.ConnectAsAsync(Factory, user);

    private static async Task<JsonElement> AnswerAsync(McpTestClient agent, string tool)
    {
        var (isError, json) = await agent.CallToolAsync(tool);
        isError.ShouldBeFalse(json.ToString());
        return json;
    }

    private async Task ArrangeAsync(string state)
    {
        switch (state)
        {
            case "notSetUp":
                return;
            case "locked":
                await SaveSettingsAsync(secretKey: SECRET_KEY);
                await LoseTheKeysAsync();
                return;
        }

        await SaveSettingsAsync();
        switch (state)
        {
            case "failing":
                await AddRunAsync(BackupRunState.Failed, TimeSpan.FromHours(2), error: "The folder could not be written to.");
                return;
            case "overdue":
                Clock.Advance(TimeSpan.FromHours(48));
                return;
            case "ok":
                await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(7), bytes: 5_000);
                return;
        }
    }

    [TestCase("notSetUp")]
    [TestCase("locked")]
    [TestCase("neverRun")]
    [TestCase("failing")]
    [TestCase("overdue")]
    [TestCase("ok")]
    public async Task Status_WhenAskedByAnAdminsAgent_ShouldMatchThePage(string state)
    {
        var admin = await AdminIdAsync();
        await WithDbAsync(db => db.Users.Where(u => u.Id == admin)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.TimeZone, "Asia/Bangkok")));
        await ArrangeAsync(state);
        await using var agent = await AgentAsync(TestUser.Ada);

        var answer = await AnswerAsync(agent, "backup_status");
        var page = await ViewAsync();

        answer.GetProperty("state").GetString().ShouldBe(state);
        foreach (var name in new[] { "state", "detail", "files", "schedule", "runs" })
        {
            // By value: the two serialisers escape characters differently.
            JsonNode.DeepEquals(JsonNode.Parse(answer.GetProperty(name).GetRawText()), JsonNode.Parse(page.GetProperty(name).GetRawText()))
                .ShouldBeTrue($"{name}: {answer.GetProperty(name)} but the page says {page.GetProperty(name)}");
        }

        answer.GetProperty("destination").GetString().ShouldBe(state switch
        {
            "notSetUp" => null,
            "locked" => "S3 bucket example-backups, prefix slideworks/",
            _ => "Folder /mnt/share/slideworks",
        });
        // Ten in the morning UTC is the clock's time; the daily 09:00 UTC run reads as the admin's 16:00.
        if (state == "neverRun")
        {
            answer.GetProperty("detail").GetString().ShouldBe("First backup tomorrow at 16:00, or back up now.");
        }
    }

    [Test]
    public async Task Status_WhenThereAreManyRuns_ShouldHoldTheNewestFive()
    {
        await SaveSettingsAsync();
        for (var hours = 1; hours <= 7; hours++)
        {
            await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(hours));
        }

        await using var agent = await AgentAsync(TestUser.Ada);

        var runs = (await AnswerAsync(agent, "backup_status")).GetProperty("runs").EnumerateArray().ToList();

        runs.Select(r => r.GetProperty("at").GetString()).ShouldBe(["1 h ago", "2 h ago", "3 h ago", "4 h ago", "5 h ago"]);
    }

    [Test]
    public async Task Tools_WhenThePersonIsNotAnAdmin_ShouldRefuse()
    {
        await SaveSettingsAsync();
        await using var agent = await AgentAsync(TestUser.Sam);

        (await CallBothAsync(agent)).ShouldBe((ADMIN_ONLY, ADMIN_ONLY, 0));
    }

    // A rejected person's token is refused before any tool is reached, so only the admin flag is taken away here.
    [Test]
    public async Task Tools_WhenTheAdminWasDemotedAfterConnecting_ShouldRefuse()
    {
        var admin = await AdminIdAsync();
        await SaveSettingsAsync();
        await using var agent = await AgentAsync(TestUser.Ada);
        await AnswerAsync(agent, "backup_status");

        await WithDbAsync(db => db.Users.Where(u => u.Id == admin)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.IsAdmin, false)));

        (await CallBothAsync(agent)).ShouldBe((ADMIN_ONLY, ADMIN_ONLY, 0));
    }

    // What each tool said, marked when it wasn't a refusal, and how many runs there are afterwards.
    private async Task<(string Status, string Run, int Runs)> CallBothAsync(McpTestClient agent)
    {
        async Task<string> SaidAsync(string tool)
        {
            var (isError, json) = await agent.CallToolAsync(tool);
            return isError ? json.GetString()! : $"{tool} answered: {json}";
        }

        var status = await SaidAsync("backup_status");
        var run = await SaidAsync("run_backup");
        return (status, run, await WithDbAsync(db => db.BackupRuns.CountAsync()));
    }

    [Test]
    public async Task Run_WhenNothingIsSetUp_ShouldAskToSaveFirst()
    {
        await using var agent = await AgentAsync(TestUser.Ada);

        var (isError, json) = await agent.CallToolAsync("run_backup");

        isError.ShouldBeTrue();
        json.GetString().ShouldBe("Save the backup settings first.");
    }

    [Test]
    public async Task Run_WhenAsked_ShouldStartOneInTheAdminsName()
    {
        var admin = await AdminIdAsync();
        await JsonAsync(await Admin.PutAsJsonAsync(ROUTE, Settings(FolderDestination(NewFolder()))));
        await using var agent = await AgentAsync(TestUser.Ada);

        var started = await AnswerAsync(agent, "run_backup");

        started.GetProperty("runs").GetArrayLength().ShouldBe(1);
        JsonElement run = default;
        await Bounded.UntilAsync(
            async () =>
            {
                run = (await AnswerAsync(agent, "backup_status")).GetProperty("runs")[0];
                return run.GetProperty("result").GetString() != "running";
            },
            "the backup run",
            TimeSpan.FromMinutes(2));
        run.GetProperty("message").GetString().ShouldBeNull();
        run.GetProperty("result").GetString().ShouldBe("done");
        run.GetProperty("by").GetString().ShouldBe("Ada Brooks");
        (await WithDbAsync(db => db.BackupRuns.Select(r => r.RequestedBy).SingleAsync())).ShouldBe(admin.ToString());
    }

    [Test]
    public async Task Status_WhenRead_ShouldNeverHoldASecret()
    {
        await SaveSettingsAsync(secretKey: SECRET_KEY);
        await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(1));
        await using var agent = await AgentAsync(TestUser.Ada);

        var answer = (await AnswerAsync(agent, "backup_status")).GetRawText();

        answer.ShouldContain("example-backups");
        answer.ShouldNotContain(SECRET_KEY);
        answer.ShouldNotContain(PASSPHRASE);
        answer.ShouldNotContain("AKIAEXAMPLE");
    }
}
