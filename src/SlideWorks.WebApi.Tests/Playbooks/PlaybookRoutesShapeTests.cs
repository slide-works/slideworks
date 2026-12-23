using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Data;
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

    private static readonly string[] PART_FIELDS = ["kind", "pageId", "shortName", "name", "owner", "visibility", "revision", "length", "missing", "files", "filesChanged"];

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakePlaybooks.Register(services);
        FakePlaybookParts.Register(services);
        FakePlaybookVisibility.Register(services);
    };

    private FakePlaybooks Playbooks => Factory.Services.GetRequiredService<FakePlaybooks>();

    [Test]
    public async Task List_WhenCalled_ShouldHavePublicGroupAndNotice()
    {
        var response = await Client.GetAsync("/api/playbooks");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.LIST_FILE, PlaybookScreenShapes.List);
        view.GetProperty("mine").GetArrayLength().ShouldBe(3);
        view.GetProperty("public")[0].GetProperty("template").GetProperty("reason").GetString().ShouldBe("notShared");
        view.GetProperty("public")[0].GetProperty("visibility").GetString().ShouldBe("public");
        view.GetProperty("mine")[0].GetProperty("visibility").GetString().ShouldBe("private");
        view.GetProperty("mine")[2].GetProperty("parts").GetRawText().ShouldBe("""{"pages":2,"ownText":true,"missing":1,"files":2}""");
        view.GetProperty("notice").GetProperty("lines").EnumerateArray().Select(line => line.GetString()).ShouldBe(
        [
            "Sharing for playbooks is now Private or Public.",
            "Quarterly update was shared by link, so it's Public now.",
            "Board update was shared with 2 named people, so it's Private now. Make it Public if they still need it.",
        ]);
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
        view.GetProperty("visibility").GetString().ShouldBe("public");
        var parts = view.GetProperty("parts").EnumerateArray().ToList();
        parts.Select(part => part.GetProperty("kind").GetString()).ShouldBe(["page", "page", "prompt", "page"]);
        parts.ShouldAllBe(part => part.EnumerateObject().Select(p => p.Name).SequenceEqual(PART_FIELDS));
        parts[3].GetProperty("missing").GetProperty("why").GetString().ShouldBe("private");
        parts[3].GetProperty("length").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("lastEdit").GetString().ShouldBe("2 min ago, Claude via MCP");
        Playbooks.Calls().ShouldContain("Get pbk_routesget001");
    }

    [Test]
    public async Task Joined_WhenCalled_ShouldMatchJoinedSample()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "routes-joined");

        var response = await Client.GetAsync($"/api/playbooks/{id}/joined");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.JOINED_FILE, PlaybookScreenShapes.Joined);
        var sample = PlaybookScreenShapes.Sample<PlaybookJoinedView>(PlaybookScreenShapes.JOINED_FILE);
        view.GetProperty("text").GetString().ShouldBe(sample.Text);
        sample.Length.ShouldBe(sample.Text.Length);
        view.GetProperty("parts").GetInt32().ShouldBe(4);
        view.GetProperty("missing").GetInt32().ShouldBe(1);
    }

    [Test]
    public async Task Joined_WhenPlaybookNotVisible_ShouldBe404()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "routes-joined-private");

        using var response = await ClientFor(TestUser.Alex).GetAsync($"/api/playbooks/{id}/joined");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public void EditorSample_WhenParts_ShouldCountLengthsFromTheirTexts()
    {
        var resolved = FakePlaybookParts.SampleResolved();
        var parts = FakePlaybookParts.EditorSample.Parts;

        resolved.Where(part => part.Text is not null).Select(part => part.Text!.Length).ShouldBe(parts.Where(part => part.Length is not null).Select(part => part.Length!.Value));
        PlaybookScreenShapes.Sample<PlaybooksView>(PlaybookScreenShapes.LIST_FILE).Mine[1].Parts.ShouldBe(new PlaybookPartsSummary(3, true, 1, 2));
    }

    [Test]
    public async Task Visibility_WhenCalled_ShouldMatchVisibilitySample()
    {
        var visibility = Factory.Services.GetRequiredService<FakePlaybookVisibility>();

        var response = await Client.PutAsJsonAsync("/api/playbooks/pbk_routesvis001/visibility", new { visibility = "public", makePagesPublic = true });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PlaybookScreenShapes.VISIBILITY_FILE, PlaybookScreenShapes.Visibility);
        view.GetProperty("pagesMadePublic")[0].GetProperty("name").GetString().ShouldBe("Stakeholder voice");
        visibility.Calls().ShouldContain("Set pbk_routesvis001");
        visibility.LastVisibility.ShouldBe(Visibility.Public);
        visibility.LastMakePagesPublic.ShouldBe(true);
    }

    [Test]
    public async Task Visibility_WhenMakePagesPublicLeftOut_ShouldDefaultToFalse()
    {
        var visibility = Factory.Services.GetRequiredService<FakePlaybookVisibility>();

        using var response = await Client.PutAsJsonAsync("/api/playbooks/pbk_routesvis002/visibility", new { visibility = "private" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        visibility.LastVisibility.ShouldBe(Visibility.Private);
        visibility.LastMakePagesPublic.ShouldBe(false);
    }

    [Test]
    public async Task DismissNotice_WhenCalled_ShouldAnswer204()
    {
        var visibility = Factory.Services.GetRequiredService<FakePlaybookVisibility>();

        using var response = await Client.PostAsync("/api/playbooks/notice/dismiss", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        visibility.Calls().ShouldContain("DismissNotice");
    }

    [Test]
    public async Task Update_WhenPartsAndMakePagesPublicSent_ShouldHandThemToTheService()
    {
        var body = new
        {
            name = "Routes form", shortName = "routes-form", purpose = "A form", template = (string?)null, prompt = "", inputs = Array.Empty<object>(), revision = 7,
            parts = new object[] { new { kind = "page", pageId = "pg_routesparts1" }, new { kind = "prompt" } },
            makePagesPublic = true,
        };

        using var response = await Client.PutAsJsonAsync("/api/playbooks/pbk_routesparts01", body);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Playbooks.LastPatch!.Parts.ShouldBe([new PlaybookPartWrite(PlaybookPartKind.Page, "pg_routesparts1"), new PlaybookPartWrite(PlaybookPartKind.Prompt)]);
        Playbooks.LastPatch.MakePagesPublic.ShouldBeTrue();
    }

    [Test]
    public async Task Create_WhenPartHasNoKind_ShouldAnswer400()
    {
        var body = new { name = "Routes form", shortName = "routes-nokind", purpose = "A form", template = (string?)null, prompt = "Build.", inputs = Array.Empty<object>(), parts = new object[] { new { pageId = "pg_routesparts1" } } };
        var before = Playbooks.Calls().Count;

        using var response = await Client.PostAsJsonAsync("/api/playbooks", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        Playbooks.Calls().Count.ShouldBe(before);
    }

    [Test]
    public async Task Create_WhenPartsLeftOut_ShouldHandOnNullParts()
    {
        using var response = await Client.PostAsJsonAsync("/api/playbooks", FORM);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        Playbooks.LastWrite!.Parts.ShouldBeNull();
        Playbooks.LastWrite.MakePagesPublic.ShouldBeFalse();
    }

    // The playbook page needs a signed-in person (D26), unlike the template page.
    [TestCase("GET", "/api/playbooks")]
    [TestCase("GET", "/api/playbooks/pbk_signedout001")]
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

    private IEnumerable<string> Calls() => Playbooks.Calls();
}
