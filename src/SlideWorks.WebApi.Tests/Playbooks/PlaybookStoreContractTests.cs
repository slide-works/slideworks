using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// The playbook store (C2, C3) through the real routes, seeded only through POST and PUT: validation aside, what a playbook
// the owner saves comes back, a stale save is refused, and delete and duplicate do what the page says. Sam owns every
// playbook; each test makes its own with a short name of its own, as short names are unique per owner.
// These are red against the stub Playbooks, which answers the sample whatever is asked; the store task turns them green.
[TestFixture]
public class PlaybookStoreContractTests : ApiTestFixture
{
    // S1a (the store) turns this green.
    [Test]
    public async Task Create_WhenValid_ShouldEchoFields()
    {
        var shortName = ShortName();

        using var response = await Client.PostAsJsonAsync("/api/playbooks", Form(shortName, name: "Quarterly update", purpose: "The leadership update"));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.EDITOR_FILE, PlaybookScreenShapes.Editor);
        view.GetProperty("id").GetString()!.ShouldMatch("^pbk_[A-Za-z0-9]{12}$");
        view.GetProperty("name").GetString().ShouldBe("Quarterly update");
        view.GetProperty("shortName").GetString().ShouldBe(shortName);
        view.GetProperty("purpose").GetString().ShouldBe("The leadership update");
        view.GetProperty("prompt").GetString().ShouldBe("## Slides\nOne per area.");
        view.GetProperty("template").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("inputs").EnumerateArray().Select(input => $"{input.GetProperty("name").GetString()}:{input.GetProperty("required").GetBoolean()}:{input.GetProperty("example").GetString()}")
            .ShouldBe(["quarter:True:Q4 2026", "team:False:Payments"]);
        view.GetProperty("revision").GetInt64().ShouldBe(1);
        view.GetProperty("canEdit").GetBoolean().ShouldBeTrue();
        view.GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("sharing").GetString().ShouldBe("private");
        view.GetProperty("sharedWith").GetInt32().ShouldBe(0);
        view.GetProperty("url").GetString().ShouldBe($"{TestAppFactory.PUBLIC_URL}/playbooks/{view.GetProperty("id").GetString()}");
    }

    // S1a (the store) turns this green.
    [Test]
    public async Task Update_WhenStale_Should409()
    {
        var created = await CreateAsync(ShortName());
        var id = created.GetProperty("id").GetString()!;
        var revision = created.GetProperty("revision").GetInt64();
        using var first = await Client.PutAsJsonAsync($"/api/playbooks/{id}", Form(created.GetProperty("shortName").GetString()!, name: "First save", revision: revision));
        first.StatusCode.ShouldBe(HttpStatusCode.OK);

        using var stale = await Client.PutAsJsonAsync($"/api/playbooks/{id}", Form(created.GetProperty("shortName").GetString()!, name: "Stale save", revision: revision));

        stale.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await stale.Content.ReadAsStringAsync()).ShouldBe("""{"error":"revision_stale","message":"This playbook changed after you opened it."}""");
        var after = await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        after.GetProperty("name").GetString().ShouldBe("First save");
        after.GetProperty("revision").GetInt64().ShouldBe(revision + 1);
    }

    // S1a (the store) turns this green.
    [Test]
    public async Task Delete_WhenOwner_ShouldHideFromList()
    {
        var created = await CreateAsync(ShortName());
        var id = created.GetProperty("id").GetString()!;

        using var response = await Client.DeleteAsync($"/api/playbooks/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var list = await Client.GetFromJsonAsync<JsonElement>("/api/playbooks");
        list.GetProperty("mine").EnumerateArray().Select(row => row.GetProperty("id").GetString()).ShouldNotContain(id);
        using var read = await Client.GetAsync($"/api/playbooks/{id}");
        read.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // S1a (the store) turns this green.
    [Test]
    public async Task Duplicate_WhenOwn_ShouldMakeCopy()
    {
        var shortName = ShortName();
        var created = await CreateAsync(shortName, name: "Sprint review");
        var id = created.GetProperty("id").GetString()!;

        using var first = await Client.PostAsync($"/api/playbooks/{id}/duplicate", content: null);
        using var second = await Client.PostAsync($"/api/playbooks/{id}/duplicate", content: null);

        first.StatusCode.ShouldBe(HttpStatusCode.Created);
        second.StatusCode.ShouldBe(HttpStatusCode.Created);
        var copy = await first.Content.ReadFromJsonAsync<JsonElement>();
        var again = await second.Content.ReadFromJsonAsync<JsonElement>();
        copy.GetProperty("id").GetString().ShouldNotBe(id);
        copy.GetProperty("name").GetString().ShouldBe("Sprint review (copy)");
        copy.GetProperty("shortName").GetString().ShouldBe($"{shortName}-copy");
        copy.GetProperty("sharing").GetString().ShouldBe("private");
        copy.GetProperty("prompt").GetString().ShouldBe(created.GetProperty("prompt").GetString());
        copy.GetProperty("inputs").GetArrayLength().ShouldBe(2);
        copy.GetProperty("revision").GetInt64().ShouldBe(1);
        again.GetProperty("shortName").GetString().ShouldBe($"{shortName}-copy-2");
    }

    // S1a (the store) turns this green.
    [Test]
    public async Task List_WhenCalled_ShouldMatchSample()
    {
        var created = await CreateAsync(ShortName(), name: "Listed playbook");

        var list = await Client.GetFromJsonAsync<JsonElement>("/api/playbooks");

        JsonShape.AssertMatches(list, PlaybookScreenShapes.LIST_FILE, PlaybookScreenShapes.List);
        var row = list.GetProperty("mine").EnumerateArray().Single(candidate => candidate.GetProperty("id").GetString() == created.GetProperty("id").GetString());
        row.GetProperty("name").GetString().ShouldBe("Listed playbook");
        row.GetProperty("requiredInputs").GetInt32().ShouldBe(1);
        row.GetProperty("optionalInputs").GetInt32().ShouldBe(1);
        row.GetProperty("sharing").GetString().ShouldBe("private");
        row.GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    // A short name of this test's own: lowercase letters and digits, 14 characters.
    private static string ShortName() => "t" + Guid.NewGuid().ToString("N")[..13];

    private static object Form(string shortName, string name = "A playbook", string purpose = "For the contract tests", long? revision = null)
    {
        var inputs = new[]
        {
            new { name = "quarter", description = "The quarter", required = true, example = "Q4 2026" },
            new { name = "team", description = "Only this team", required = false, example = "Payments" },
        };
        return revision is { } current
            ? new { name, shortName, purpose, template = (string?)null, prompt = "## Slides\nOne per area.", inputs, revision = (long?)current }
            : new { name, shortName, purpose, template = (string?)null, prompt = "## Slides\nOne per area.", inputs, revision = (long?)null };
    }

    private async Task<JsonElement> CreateAsync(string shortName, string name = "A playbook")
    {
        using var response = await Client.PostAsJsonAsync("/api/playbooks", Form(shortName, name));
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}
