using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Templates;

// SW-1857: whether a published template's draft differs from its latest version, how many checks stop an unpublished
// draft, and discarding the draft. Everything goes through the public routes.
[TestFixture]
public class TemplateDraftWaitingTests : ApiTestFixture
{
    [Test]
    public async Task DraftWaiting_WhenAValueIsChangedAndChangedBack_ShouldFollowTheDifference()
    {
        var id = await CreateAsync();
        var purpose = (await EditorAsync(id)).GetProperty("manifest").GetProperty("purpose").GetString();
        (await EditorAsync(id)).GetProperty("draftWaiting").GetBoolean().ShouldBeFalse();
        await PublishAsync(id);
        (await EditorAsync(id)).GetProperty("draftWaiting").GetBoolean().ShouldBeFalse();

        var changed = await SaveAsync(id, manifest => manifest["purpose"] = "Changed");

        changed.GetProperty("draftWaiting").GetBoolean().ShouldBeTrue();
        (await RowAsync(id)).GetProperty("draftWaiting").GetBoolean().ShouldBeTrue();
        var back = await SaveAsync(id, manifest => manifest["purpose"] = purpose);
        back.GetProperty("draftWaiting").GetBoolean().ShouldBeFalse();
        (await RowAsync(id)).GetProperty("draftWaiting").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task DraftWaiting_WhenALayoutIsTakenOutAndPutBackLast_ShouldBeFalse()
    {
        var id = await CreateAsync();
        await PublishAsync(id);

        var moved = await SaveAsync(id, manifest =>
        {
            var layouts = manifest["layouts"]!.AsArray();
            var first = layouts[0]!.GetValue<string>();
            layouts.RemoveAt(0);
            layouts.Add(first);
        });

        moved.GetProperty("draftWaiting").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task List_WhenAnUnpublishedDraftFailsAPaletteCheck_ShouldCountIt()
    {
        var id = await CreateAsync();
        (await RowAsync(id)).GetProperty("checksLeft").GetInt32().ShouldBe(0);
        var sample = await File.ReadAllTextAsync(Path.Combine(Path.GetDirectoryName(JsonShape.ScreensDirectory())!, "template-manifest.sample.json"));
        var palette = JsonNode.Parse(sample)!["palette"]!.DeepClone();
        palette["accent-2"] = "#a5f3fc";

        var saved = await SaveAsync(id, manifest => manifest["palette"] = palette);

        (await RowAsync(id)).GetProperty("checksLeft").GetInt32().ShouldBe(1);
        saved.GetProperty("checklist").EnumerateArray().Where(r => r.GetProperty("blocks").GetBoolean())
            .Select(r => r.GetProperty("key").GetString()).ShouldBe(["palette"]);
    }

    [Test]
    public async Task DiscardDraft_WhenPublished_ShouldGoBackToTheLatestVersion()
    {
        var id = await CreateAsync();
        await PublishAsync(id);
        var changed = await SaveAsync(id, manifest => manifest["label"] = "Renamed");

        var response = await DiscardAsync(Client, id, changed.GetProperty("revision").GetInt32());

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("draftWaiting").GetBoolean().ShouldBeFalse();
        view.GetProperty("name").GetString().ShouldBe("Mine");
        view.GetProperty("revision").GetInt32().ShouldBe(changed.GetProperty("revision").GetInt32() + 1);
    }

    [Test]
    public async Task DiscardDraft_WhenRefused_ShouldKeepTheDraft()
    {
        var id = await CreateAsync();
        var never = await DiscardAsync(Client, id, 1);
        await PublishAsync(id);
        var changed = await SaveAsync(id, manifest => manifest["purpose"] = "Changed");
        var stale = await DiscardAsync(Client, id, changed.GetProperty("revision").GetInt32() - 1);
        using var alex = ClientFor(TestUser.Alex);
        var other = await DiscardAsync(alex, id, changed.GetProperty("revision").GetInt32());

        never.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        stale.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        other.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await EditorAsync(id)).GetProperty("draftWaiting").GetBoolean().ShouldBeTrue();
    }

    private static Task<HttpResponseMessage> DiscardAsync(HttpClient client, string id, int revision)
        => client.PostAsJsonAsync($"/api/templates/{id}/discard-draft", new { revision });

    private async Task<string> CreateAsync()
    {
        var response = await Client.PostAsJsonAsync("/api/templates", new { basedOn = "talk", name = "Mine" });
        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    private async Task PublishAsync(string id)
    {
        var response = await Client.PostAsync($"/api/templates/{id}/publish", null);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private Task<JsonElement> EditorAsync(string id) => Client.GetFromJsonAsync<JsonElement>($"/api/templates/{id}");

    private async Task<JsonElement> RowAsync(string id)
        => (await Client.GetFromJsonAsync<JsonElement>("/api/templates")).GetProperty("mine").EnumerateArray()
            .Single(r => r.GetProperty("id").GetString() == id);

    private async Task<JsonElement> SaveAsync(string id, Action<JsonNode> change)
    {
        var editor = await EditorAsync(id);
        var manifest = JsonNode.Parse(editor.GetProperty("manifest").GetRawText())!;
        change(manifest);
        var response = await Client.PutAsJsonAsync($"/api/templates/{id}", new { manifest, revision = editor.GetProperty("revision").GetInt32() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}
