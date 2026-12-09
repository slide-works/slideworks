using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// Sam owns each playbook; Alex and Mira are the people it is shared with. Rows come from PlaybookRowSeed.
[TestFixture]
public class PlaybookSharingTests : ApiTestFixture
{
    [Test]
    public async Task Set_WhenNamed_ShouldListViewersLowerCase()
    {
        var id = await SeedAsync();

        using var put = await Client.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "named", viewers = new[] { " Mira@Team.Example ", "ALEX@team.example" } });

        put.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await put.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.SHARING_FILE, PlaybookScreenShapes.Sharing);
        Viewers(view).ShouldBe(["alex@team.example", "mira@team.example"]);
        view.GetProperty("level").GetString().ShouldBe("named");
    }

    [Test]
    public async Task Set_WhenLevelChanges_ShouldKeepViewers()
    {
        var id = await SeedAsync();
        (await Client.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "named", viewers = new[] { "alex@team.example" } })).Dispose();

        using var put = await Client.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "private" });

        var view = await put.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("level").GetString().ShouldBe("private");
        Viewers(view).ShouldBe(["alex@team.example"]);
    }

    [Test]
    public async Task Public_WhenPrivateWithViewerRow_Should404()
    {
        var id = await SeedAsync();
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);

        using var response = await alex.GetAsync($"/api/playbooks/{id}/public");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Set_WhenNotOwner_Should404()
    {
        var id = await SeedAsync(DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);

        using var put = await alex.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "link" });
        using var get = await alex.GetAsync($"/api/playbooks/{id}/sharing");

        put.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        get.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Set_WhenLevelIsUnknown_ShouldAnswerTheGenericError()
    {
        var id = await SeedAsync();

        using var response = await Client.PutAsync($"/api/playbooks/{id}/sharing", Json("""{"level":"everyone"}"""));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldBeGenericErrorAsync(response, SharingService.LEVEL_INVALID);
    }

    [Test]
    public async Task Set_WhenMoreThan50Viewers_ShouldAnswerTheGenericError()
    {
        var id = await SeedAsync();
        var viewers = Enumerable.Range(0, 51).Select(i => $"person{i}@team.example");

        using var response = await Client.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "named", viewers });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldBeGenericErrorAsync(response, ViewerEmails.TOO_MANY);
    }

    [Test]
    public async Task Public_WhenLinkAndSignedIn_ShouldShowPromptAndInputs()
    {
        var id = await SeedAsync(DeckSharing.Link, "Make the sprint deck.", [new PlaybookSeedInput("sprint", "The sprint", true, "Sprint 10"), new PlaybookSeedInput("team", "The team", false, "Core")]);
        using var mira = ClientFor(TestUser.Mira);

        var view = await mira.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/public");

        JsonShape.AssertMatches(view, PlaybookScreenShapes.PUBLIC_FILE, PlaybookScreenShapes.Public);
        view.GetProperty("prompt").GetString().ShouldBe("Make the sprint deck.");
        view.GetProperty("owner").GetString().ShouldBe("Sam Rivera");
        view.GetProperty("inputs").EnumerateArray().Select(i => $"{i.GetProperty("name").GetString()}:{i.GetProperty("required").GetBoolean()}").ShouldBe(["sprint:True", "team:False"]);
    }

    [Test]
    public async Task Public_WhenSignedOut_Should401()
    {
        var id = await SeedAsync(DeckSharing.Link);
        using var stranger = ClientFor(TestUser.Anonymous);

        using var response = await stranger.GetAsync($"/api/playbooks/{id}/public");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Public_WhenPrivateStranger_Should404()
    {
        var id = await SeedAsync();
        using var mira = ClientFor(TestUser.Mira);

        using var response = await mira.GetAsync($"/api/playbooks/{id}/public");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Public_WhenDeleted_Should404()
    {
        var id = await SeedAsync(DeckSharing.Link);
        await PlaybookRowSeed.DeletedAsync(Factory, id);
        using var mira = ClientFor(TestUser.Mira);

        using var response = await mira.GetAsync($"/api/playbooks/{id}/public");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Use_WhenLink_ShouldAddToSharedWithYouOnce()
    {
        var id = await SeedAsync(DeckSharing.Link);
        using var mira = ClientFor(TestUser.Mira);

        using var first = await mira.PostAsync($"/api/playbooks/{id}/use", null);
        using var second = await mira.PostAsync($"/api/playbooks/{id}/use", null);

        first.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        second.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var list = await mira.GetFromJsonAsync<JsonElement>("/api/playbooks");
        list.GetProperty("shared").EnumerateArray().Count(p => p.GetProperty("id").GetString() == id).ShouldBe(1);
        var sharing = await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/sharing");
        Viewers(sharing).ShouldBe([TestUser.Mira.Email]);
    }

    [Test]
    public async Task Use_WhenOwner_ShouldWriteNothing()
    {
        var id = await SeedAsync(DeckSharing.Link);

        using var response = await Client.PostAsync($"/api/playbooks/{id}/use", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        Viewers(await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/sharing")).ShouldBeEmpty();
    }

    [Test]
    public async Task Use_WhenPrivateOrNamedWithoutCaller_Should404()
    {
        var privateId = await SeedAsync();
        var namedId = await SeedAsync(DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, namedId, TestUser.Alex.Email);
        using var mira = ClientFor(TestUser.Mira);

        using var first = await mira.PostAsync($"/api/playbooks/{privateId}/use", null);
        using var second = await mira.PostAsync($"/api/playbooks/{namedId}/use", null);

        first.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        second.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Use_WhenDeleted_Should404()
    {
        var id = await SeedAsync(DeckSharing.Link);
        await PlaybookRowSeed.DeletedAsync(Factory, id);
        using var mira = ClientFor(TestUser.Mira);

        using var response = await mira.PostAsync($"/api/playbooks/{id}/use", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Public_WhenNamedAndListed_Should200ButUnlistedStranger404()
    {
        var id = await SeedAsync(DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);
        using var mira = ClientFor(TestUser.Mira);

        using var listed = await alex.GetAsync($"/api/playbooks/{id}/public");
        using var stranger = await mira.GetAsync($"/api/playbooks/{id}/public");

        listed.StatusCode.ShouldBe(HttpStatusCode.OK);
        stranger.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Use_WhenNamedAndAlreadyListed_ShouldAnswer204AndAddNoSecondRow()
    {
        var id = await SeedAsync(DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);

        using var response = await alex.PostAsync($"/api/playbooks/{id}/use", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        Viewers(await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/sharing")).ShouldBe([TestUser.Alex.Email]);
    }

    private Task<string> SeedAsync(DeckSharing access = DeckSharing.Private, string prompt = "Build the deck.", IReadOnlyList<PlaybookSeedInput>? inputs = null)
        => PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "s" + Guid.NewGuid().ToString("N")[..13], access: access, prompt: prompt, inputs: inputs);

    private static StringContent Json(string body) => new(body, Encoding.UTF8, "application/json");

    private static IEnumerable<string?> Viewers(JsonElement view) => view.GetProperty("viewers").EnumerateArray().Select(v => v.GetString());

    // The generic { error } body, not a ProblemDetails.
    private static async Task ShouldBeGenericErrorAsync(HttpResponseMessage response, string message)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.TryGetProperty("error", out var error).ShouldBeTrue();
        error.GetString().ShouldBe(message);
        body.TryGetProperty("title", out _).ShouldBeFalse();
    }
}
