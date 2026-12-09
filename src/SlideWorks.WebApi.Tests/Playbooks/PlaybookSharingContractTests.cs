using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// Playbook sharing (C2, C3) through the real routes, seeded only through POST and PUT sharing. Sam owns every playbook;
// Alex and Mira are the people it is shared with. These are red against the stub PlaybookSharing, which answers the sample
// whatever is asked; the sharing task turns them green.
[TestFixture]
public class PlaybookSharingContractTests : ApiTestFixture
{
    // S1b (sharing) turns this green.
    [Test]
    public async Task Set_WhenNamed_ShouldEchoViewers()
    {
        var id = await CreateAsync();

        using var put = await Client.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "named", viewers = new[] { " Mira@Team.Example ", "alex@team.example", "ALEX@team.example" } });
        var read = await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/sharing");

        put.StatusCode.ShouldBe(HttpStatusCode.OK);
        foreach (var view in new[] { await put.Content.ReadFromJsonAsync<JsonElement>(), read })
        {
            JsonShape.AssertMatches(view, PlaybookScreenShapes.SHARING_FILE, PlaybookScreenShapes.Sharing);
            view.GetProperty("level").GetString().ShouldBe("named");
            view.GetProperty("viewers").EnumerateArray().Select(v => v.GetString()).ShouldBe(["alex@team.example", "mira@team.example"]);
            view.GetProperty("link").GetString().ShouldBe($"{TestAppFactory.PUBLIC_URL}/pb/{id}");
        }
        var editor = await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        editor.GetProperty("sharing").GetString().ShouldBe("named");
        editor.GetProperty("sharedWith").GetInt32().ShouldBe(2);
    }

    // S1b (sharing) turns this green.
    [Test]
    public async Task Public_WhenLink_ShouldShowPlaybook()
    {
        var id = await CreateAsync();
        using var shared = await Client.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "link" });
        shared.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var mira = ClientFor(TestUser.Mira);

        using var response = await mira.GetAsync($"/api/playbooks/{id}/public");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.PUBLIC_FILE, PlaybookScreenShapes.Public);
        view.GetProperty("id").GetString().ShouldBe(id);
        view.GetProperty("name").GetString().ShouldBe("Shared playbook");
        view.GetProperty("owner").GetString().ShouldBe("Sam Rivera");
        view.GetProperty("prompt").GetString().ShouldBe("Build the deck.");
        view.GetProperty("templateName").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("inputs").EnumerateArray().Select(input => $"{input.GetProperty("name").GetString()}:{input.GetProperty("required").GetBoolean()}").ShouldBe(["sprint:True"]);
    }

    // S1b (sharing) turns this green.
    [Test]
    public async Task Get_WhenCalled_ShouldMatchSample()
    {
        var id = await CreateAsync();

        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/sharing");

        JsonShape.AssertMatches(view, PlaybookScreenShapes.SHARING_FILE, PlaybookScreenShapes.Sharing);
        view.GetProperty("level").GetString().ShouldBe("private");
        view.GetProperty("viewers").GetArrayLength().ShouldBe(0);
        view.GetProperty("link").GetString().ShouldBe($"{TestAppFactory.PUBLIC_URL}/pb/{id}");
        view.GetProperty("templateWarning").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    private async Task<string> CreateAsync()
    {
        var form = new
        {
            name = "Shared playbook",
            shortName = "s" + Guid.NewGuid().ToString("N")[..13],
            purpose = "For the sharing tests",
            template = (string?)null,
            prompt = "Build the deck.",
            inputs = new[] { new { name = "sprint", description = "The sprint", required = true, example = "Sprint 10" } },
        };
        using var response = await Client.PostAsJsonAsync("/api/playbooks", form);
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }
}
