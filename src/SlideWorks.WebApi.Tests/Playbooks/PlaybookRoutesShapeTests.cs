using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// The playbook routes (C3) over the two fakes, never the stubs: what each route answers on the wire against its screen
// sample, what it hands to its service, and who may call it. The fixture's app and its fakes are shared, so each test
// uses a playbook id of its own.
[TestFixture]
public class PlaybookRoutesShapeTests : ApiTestFixture
{
    private static readonly object FORM = new
    {
        name = "Routes form",
        shortName = "routes-form",
        purpose = "A form for the route tests",
        template = (string?)null,
        prompt = "Build the deck.",
        inputs = new[] { new { name = "sprint", description = "The sprint", required = true, example = "Sprint 10" } },
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakePlaybooks.Register(services);
        FakePlaybookSharing.Register(services);
    };

    private FakePlaybooks Playbooks => Factory.Services.GetRequiredService<FakePlaybooks>();

    private FakePlaybookSharing Sharing => Factory.Services.GetRequiredService<FakePlaybookSharing>();

    [Test]
    public async Task GetPlaybooks_WhenCalled_ShouldMatchScreenSample()
    {
        var response = await Client.GetAsync("/api/playbooks");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.LIST_FILE, PlaybookScreenShapes.List);
        view.GetProperty("mine").GetArrayLength().ShouldBe(3);
        view.GetProperty("shared")[0].GetProperty("template").GetProperty("reason").GetString().ShouldBe("notShared");
        view.GetProperty("mine")[1].GetProperty("sharing").GetString().ShouldBe("named");
        Playbooks.Calls().ShouldContain("List");
    }

    [Test]
    public async Task GetPlaybook_WhenCalled_ShouldMatchScreenSample()
    {
        var response = await Client.GetAsync("/api/playbooks/pbk_routesget001");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.EDITOR_FILE, PlaybookScreenShapes.Editor);
        view.GetProperty("inputs").GetArrayLength().ShouldBe(4);
        view.GetProperty("lastEdit").GetString().ShouldBe("2 min ago, Claude via MCP");
        Playbooks.Calls().ShouldContain("Get pbk_routesget001");
    }

    [Test]
    public async Task GetSharing_WhenCalled_ShouldMatchScreenSample()
    {
        var response = await Client.GetAsync("/api/playbooks/pbk_routesshr001/sharing");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadAsStringAsync();
        JsonShape.AssertMatches(JsonDocument.Parse(body).RootElement, PlaybookScreenShapes.SHARING_FILE, PlaybookScreenShapes.Sharing);
        body.ShouldContain("\"level\":\"named\"", Case.Sensitive);
        body.ShouldContain("\"canShareTemplate\":true", Case.Sensitive);
        Sharing.Calls().ShouldContain("Get pbk_routesshr001");
    }

    [Test]
    public async Task GetPublic_WhenSignedIn_ShouldMatchScreenSample()
    {
        var response = await Client.GetAsync("/api/playbooks/pbk_routespub001/public");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.PUBLIC_FILE, PlaybookScreenShapes.Public);
        view.GetProperty("inputs").EnumerateArray().Select(input => input.GetProperty("name").GetString()).ShouldBe(["sprint", "quarter", "team", "highlights"]);
        Sharing.Calls().ShouldContain("Public pbk_routespub001 signedIn");
    }

    // The playbook page needs a signed-in person (D26), unlike the template page.
    [TestCase("GET", "/api/playbooks")]
    [TestCase("GET", "/api/playbooks/pbk_signedout001")]
    [TestCase("GET", "/api/playbooks/pbk_signedout001/sharing")]
    [TestCase("GET", "/api/playbooks/pbk_signedout001/public")]
    [TestCase("POST", "/api/playbooks/pbk_signedout001/use")]
    [TestCase("DELETE", "/api/playbooks/pbk_signedout001")]
    public async Task Call_WhenSignedOut_ShouldBe401(string method, string path)
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        var response = await anonymous.SendAsync(new HttpRequestMessage(new HttpMethod(method), path));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        Calls().ShouldNotContain(call => call.Contains("pbk_signedout001"));
    }

    [TestCase("/api/playbooks")]
    [TestCase("/api/playbooks/pbk_pending0001")]
    [TestCase("/api/playbooks/pbk_pending0001/sharing")]
    [TestCase("/api/playbooks/pbk_pending0001/public")]
    public async Task Get_WhenPending_ShouldBe403(string path)
    {
        using var pending = ClientFor(TestUser.NewPending());

        var response = await pending.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("pending_approval");
        Calls().ShouldNotContain(call => call.Contains("pbk_pending0001"));
    }

    [Test]
    public async Task Create_WhenCalled_ShouldAnswer201AndHandTheFormToTheService()
    {
        var response = await Client.PostAsJsonAsync("/api/playbooks", FORM);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), PlaybookScreenShapes.EDITOR_FILE, PlaybookScreenShapes.Editor);
        Playbooks.LastWrite!.ShortName.ShouldBe("routes-form");
        Playbooks.LastWrite.Template.ShouldBeNull();
        Playbooks.LastWrite.Inputs.Single().Required.ShouldBeTrue();
    }

    [Test]
    public async Task Update_WhenTemplateIsNull_ShouldHandAClearingPatchAndTheRevision()
    {
        var response = await Client.PutAsJsonAsync("/api/playbooks/pbk_routesput001", new { name = "Routes form", shortName = "routes-form", purpose = "p", template = (string?)null, prompt = "x", inputs = Array.Empty<object>(), revision = 7 });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Playbooks.Calls().ShouldContain("Update pbk_routesput001");
        Playbooks.LastRevision.ShouldBe(7);
        Playbooks.LastPatch!.Template.ShouldBe("");
        Playbooks.LastPatch.Name.ShouldBe("Routes form");
        Playbooks.LastPatch.Inputs.ShouldNotBeNull().ShouldBeEmpty();
    }

    [Test]
    public async Task Update_WhenTemplateIsNamed_ShouldHandThatTemplate()
    {
        var response = await Client.PutAsJsonAsync("/api/playbooks/pbk_routesput002", new { name = "n", shortName = "nn", purpose = "p", template = "workshop", prompt = "x", inputs = Array.Empty<object>(), revision = 1 });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Playbooks.LastPatch!.Template.ShouldBe("workshop");
    }

    [Test]
    public async Task Update_WhenRevisionIsLeftOut_ShouldBe400()
    {
        var response = await Client.PutAsJsonAsync("/api/playbooks/pbk_routesput003", new { name = "n", shortName = "nn", purpose = "p", prompt = "x", inputs = Array.Empty<object>() });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        Calls().ShouldNotContain("Update pbk_routesput003");
    }

    [Test]
    public async Task Delete_WhenCalled_ShouldAnswer204()
    {
        var response = await Client.DeleteAsync("/api/playbooks/pbk_routesdel001");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        Playbooks.Calls().ShouldContain("Delete pbk_routesdel001");
    }

    [Test]
    public async Task Duplicate_WhenCalled_ShouldAnswer201WithTheEditorView()
    {
        var response = await Client.PostAsync("/api/playbooks/pbk_routesdup001/duplicate", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), PlaybookScreenShapes.EDITOR_FILE, PlaybookScreenShapes.Editor);
        Playbooks.Calls().ShouldContain("Duplicate pbk_routesdup001");
    }

    [Test]
    public async Task PutSharing_WhenCalled_ShouldHandTheLevelAndViewersToTheService()
    {
        var response = await Client.PutAsJsonAsync("/api/playbooks/pbk_routesset001/sharing", new { level = "named", viewers = new[] { "alex@team.example" } });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), PlaybookScreenShapes.SHARING_FILE, PlaybookScreenShapes.Sharing);
        Sharing.Calls().ShouldContain("Set pbk_routesset001 Named alex@team.example");
    }

    [Test]
    public async Task Use_WhenSignedIn_ShouldAnswer204()
    {
        var response = await Client.PostAsync("/api/playbooks/pbk_routesuse001/use", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        Sharing.Calls().ShouldContain("Use pbk_routesuse001");
    }

    [Test]
    public async Task Update_WhenTheServiceRefuses_ShouldAnswer400WithTheCodeFieldAndMessage()
    {
        Playbooks.Refuse(new PlaybookRefusedException(PlaybookErrorCodes.SHORT_NAME_TAKEN, "shortName", "You already have a playbook called routes-form."));
        try
        {
            var response = await Client.PostAsJsonAsync("/api/playbooks", FORM);

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"short_name_taken","field":"shortName","message":"You already have a playbook called routes-form."}""");
        }
        finally
        {
            Playbooks.Refuse(null);
        }
    }

    // A stale revision is 409 with the same body, and the field is left out when the refusal has none.
    [Test]
    public async Task Update_WhenTheRevisionIsStale_ShouldAnswer409WithTheSameBody()
    {
        Playbooks.Refuse(new PlaybookRefusedException(PlaybookErrorCodes.REVISION_STALE, null, "This playbook changed after you opened it."));
        try
        {
            var response = await Client.PutAsJsonAsync("/api/playbooks/pbk_routesput004", new { name = "n", shortName = "nn", purpose = "p", prompt = "x", inputs = Array.Empty<object>(), revision = 1 });

            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"revision_stale","message":"This playbook changed after you opened it."}""");
        }
        finally
        {
            Playbooks.Refuse(null);
        }
    }

    // The stubs registered until the real services land read the sample files themselves, so the app runs in the final
    // shape, and a change to a sample changes the stub's answer with it.
    [Test]
    public void Stubs_WhenAsked_ShouldMatchTheScreenShapes()
    {
        var list = PlaybookSamples.Read<PlaybooksView>(PlaybookSamples.LIST);
        var sharing = PlaybookSamples.Read<PlaybookSharingView>(PlaybookSamples.SHARING);

        list.Mine.Count.ShouldBe(3);
        sharing.TemplateWarning.ShouldNotBeNull().People.ShouldBe(["mira@team.example"]);
    }

    private IEnumerable<string> Calls() => Playbooks.Calls().Concat(Sharing.Calls());
}
