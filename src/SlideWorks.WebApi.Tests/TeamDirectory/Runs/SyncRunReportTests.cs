using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

// POST /SyncRuns on the listener (C5). No sync command here, so the only runs are the ones reported and seeded.
[TestFixture]
public class SyncRunReportTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    private int Port => Factory.Services.GetRequiredService<DirectorySettings>().Port!.Value;

    private static Dictionary<string, object?> Body(string result = "failed", string? message = "Refused by hand.", Guid? id = null) => new()
    {
        ["id"] = id,
        ["result"] = result,
        ["groupsAdded"] = 2,
        ["groupsRenamed"] = 0,
        ["groupsDeleted"] = 0,
        ["membersAdded"] = 0,
        ["membersRemoved"] = 3,
        ["message"] = message,
    };

    private async Task<HttpResponseMessage> PostAsync(object body)
    {
        using var scim = new ScimClient(Port);
        return await scim.PostAsync("SyncRuns", body);
    }

    private async Task<JsonElement[]> RunsAsync() => [.. (await Runs.SyncHost.ViewAsync(Factory)).GetProperty("runs").EnumerateArray()];

    [SetUp]
    public void MoveOn() => Clock.Advance(TimeSpan.FromMinutes(1));

    [Test]
    public async Task Post_WhenThereIsNoRunId_ShouldAddAFinishedRun()
    {
        var before = (await RunsAsync()).Length;

        using var response = await PostAsync(Body("refused"));

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var runs = await RunsAsync();
        runs.Length.ShouldBe(before + 1);
        runs[0].GetProperty("result").GetString().ShouldBe("refused");
        runs[0].GetProperty("teams").GetString().ShouldBe("2 added");
        runs[0].GetProperty("people").GetString().ShouldBe("3 removed");
        runs[0].GetProperty("message").GetString().ShouldBe("Refused by hand.");
    }

    [Test]
    public async Task Post_WhenTheIdIsUnknownOrFinished_ShouldAnswer409AndWriteNothing()
    {
        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Running, Clock.GetUtcNow());
        var id = await RunningIdAsync();
        using var finished = await PostAsync(Body(id: id, message: "First."));
        finished.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var before = (await RunsAsync()).Length;

        foreach (var other in new[] { id, Guid.NewGuid() })
        {
            using var response = await PostAsync(Body(id: other, message: "Second."));

            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            (await ScimClient.ReadAsync(response)).GetProperty("status").GetString().ShouldBe("409");
        }

        var runs = await RunsAsync();
        runs.Length.ShouldBe(before);
        runs[0].GetProperty("message").GetString().ShouldBe("First.");
    }

    [TestCase("result", "done")]
    [TestCase("result", null)]
    [TestCase("groupsAdded", null)]
    [TestCase("membersRemoved", -1)]
    public async Task Post_WhenTheReportIsIncomplete_ShouldAnswer400AndWriteNothing(string property, object? value)
    {
        var before = (await RunsAsync()).Length;
        var body = Body();
        body[property] = value;

        using var response = await PostAsync(body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ScimClient.ReadAsync(response)).GetProperty("scimType").GetString().ShouldBe("invalidValue");
        (await RunsAsync()).Length.ShouldBe(before);
    }

    [Test]
    public async Task Post_WhenTheMessageIsTooLongForItsColumn_ShouldCutItBetweenCharacters()
    {
        // The emoji is two UTF-16 units and straddles the limit.
        var message = "a\0" + new string('b', 498) + "\U0001F600tail";

        using var response = await PostAsync(Body(message: message));

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await RunsAsync())[0].GetProperty("message").GetString().ShouldBe("a" + new string('b', 498));
    }

    [Test]
    public async Task Post_WhenASyncedRunCarriesAMessage_ShouldNotKeepIt()
    {
        using var response = await PostAsync(Body("synced", "All good."));

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var newest = (await RunsAsync())[0];
        newest.GetProperty("result").GetString().ShouldBe("synced");
        newest.GetProperty("message").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    private async Task<Guid> RunningIdAsync()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return db.DirectorySyncRuns.Single(r => r.Result == DirectorySyncResult.Running).Id;
    }
}
