using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Playbooks;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages;

// The page routes (C2) over FakePages, never the stubs: what each route answers on the wire against its screen sample, what
// it hands to its service, and who may call it. The fixture's app and its fake are shared, so each test uses a page id of
// its own.
[TestFixture]
public class PageRoutesShapeTests : ApiTestFixture
{
    private static readonly object FORM = new { name = "Routes page", shortName = "routes-page", purpose = "A page for the route tests", text = "Do the thing." };

    protected override Action<IServiceCollection>? ConfigureTestServices => FakePages.Register;

    private FakePages Pages => Factory.Services.GetRequiredService<FakePages>();

    [Test]
    public async Task List_WhenCalled_ShouldMatchPagesSample()
    {
        var response = await Client.GetAsync("/api/pages");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PageScreenShapes.LIST_FILE, PageScreenShapes.List);
        view.GetProperty("pages").GetArrayLength().ShouldBe(5);
        view.GetProperty("pages")[3].GetProperty("visibility").GetString().ShouldBe("public");
        view.GetProperty("pages")[4].GetProperty("visibility").GetString().ShouldBe("private");
        view.GetProperty("pages")[3].GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);
        Pages.Calls().ShouldContain("List");
        Pages.LastScope.ShouldBe(PageScope.All);
    }

    [Test]
    public async Task List_WhenScopeQueryAndCursorAreGiven_ShouldHandThemToTheService()
    {
        var response = await Client.GetAsync("/api/pages?scope=yours&q=sprint&cursor=abc");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Pages.LastScope.ShouldBe(PageScope.Yours);
        Pages.LastQuery.ShouldBe("sprint");
        Pages.LastCursor.ShouldBe("abc");
    }

    [Test]
    public async Task List_WhenScopeUnknown_ShouldAnswer400()
    {
        var before = Pages.Calls().Count;

        var response = await Client.GetAsync("/api/pages?scope=everything");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldNotBeNullOrEmpty();
        Pages.Calls().Count.ShouldBe(before);
    }

    [Test]
    public async Task Get_WhenCalled_ShouldMatchPageEditorSample()
    {
        var response = await Client.GetAsync("/api/pages/pg_routesget001");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PageScreenShapes.EDITOR_FILE, PageScreenShapes.Editor);
        view.GetProperty("usedIn").GetProperty("yours").GetArrayLength().ShouldBe(2);
        view.GetProperty("usedIn").GetProperty("others").GetInt32().ShouldBe(1);
        view.GetProperty("server").GetString().ShouldBe("slideworks.example");
        view.GetProperty("revision").GetInt64().ShouldBe(4);
        Pages.Calls().ShouldContain("Get pg_routesget001");
    }

    [Test]
    public async Task Create_WhenCalled_ShouldAnswer201AndHandTheFormToTheService()
    {
        var response = await Client.PostAsJsonAsync("/api/pages", FORM);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), PageScreenShapes.EDITOR_FILE, PageScreenShapes.Editor);
        Pages.LastWrite!.ShortName.ShouldBe("routes-page");
        Pages.LastWrite.Text.ShouldBe("Do the thing.");
    }

    [Test]
    public async Task Create_WhenTextIsLeftOut_ShouldBe400()
    {
        var response = await Client.PostAsJsonAsync("/api/pages", new { name = "n", shortName = "nn", purpose = "p" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        Pages.Calls().ShouldNotContain("Create nn");
    }

    [Test]
    public async Task Update_WhenCalled_ShouldHandTheWholeFormAndTheRevision()
    {
        var response = await Client.PutAsJsonAsync("/api/pages/pg_routesput001", new { name = "Routes page", shortName = "routes-page", purpose = "p", text = "x", revision = 7 });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), PageScreenShapes.EDITOR_FILE, PageScreenShapes.Editor);
        Pages.Calls().ShouldContain("Update pg_routesput001");
        Pages.LastRevision.ShouldBe(7);
        Pages.LastPatch.ShouldBe(new PagePatch("Routes page", "routes-page", "p", "x"));
    }

    [Test]
    public async Task Update_WhenRevisionIsLeftOut_ShouldBe400()
    {
        var response = await Client.PutAsJsonAsync("/api/pages/pg_routesput002", new { name = "n", shortName = "nn", purpose = "p", text = "x" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        Pages.Calls().ShouldNotContain("Update pg_routesput002");
    }

    [Test]
    public async Task Put_WhenRefused_ShouldAnswer400WithFieldAndMessage()
    {
        Pages.Refuse(new PageRefusedException(PageErrorCodes.SHORT_NAME_TAKEN, "shortName", "You already have a page called routes-page."));
        try
        {
            var response = await Client.PutAsJsonAsync("/api/pages/pg_routesput003", new { name = "n", shortName = "routes-page", purpose = "p", text = "x", revision = 1 });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"short_name_taken","field":"shortName","message":"You already have a page called routes-page."}""");
        }
        finally
        {
            Pages.Refuse(null);
        }
    }

    [Test]
    public async Task Create_WhenRefused_ShouldAnswer400WithTheSameBody()
    {
        Pages.Refuse(new PageRefusedException(PageErrorCodes.TEXT_INVALID, "text", "The text is empty."));
        try
        {
            var response = await Client.PostAsJsonAsync("/api/pages", FORM);

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"text_invalid","field":"text","message":"The text is empty."}""");
        }
        finally
        {
            Pages.Refuse(null);
        }
    }

    // A stale revision is 409 with the same body, and the field is left out when the refusal has none.
    [Test]
    public async Task Put_WhenRevisionStale_ShouldAnswer409WithCode()
    {
        Pages.Refuse(new PageRefusedException(PageErrorCodes.REVISION_STALE, null, "This page changed after you opened it."));
        try
        {
            var response = await Client.PutAsJsonAsync("/api/pages/pg_routesput004", new { name = "n", shortName = "nn", purpose = "p", text = "x", revision = 1 });

            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"revision_stale","message":"This page changed after you opened it."}""");
        }
        finally
        {
            Pages.Refuse(null);
        }
    }

    [Test]
    public async Task SetVisibility_WhenCalled_ShouldMatchVisibilitySample()
    {
        var response = await Client.PutAsJsonAsync("/api/pages/pg_routesvis001/visibility", new { visibility = "private", confirm = true });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PageScreenShapes.VISIBILITY_FILE, PageScreenShapes.Visibility);
        view.GetProperty("visibility").GetString().ShouldBe("private");
        view.GetProperty("applied").GetBoolean().ShouldBeTrue();
        view.GetProperty("othersLosing").GetInt32().ShouldBe(1);
        view.GetProperty("playbooksMadePrivate").GetArrayLength().ShouldBe(1);
        Pages.Calls().ShouldContain("SetVisibility pg_routesvis001");
        Pages.LastVisibility.ShouldBe(Visibility.Private);
        Pages.LastConfirm.ShouldBe(true);
    }

    [Test]
    public async Task SetVisibility_WhenConfirmIsLeftOut_ShouldHandFalse()
    {
        var response = await Client.PutAsJsonAsync("/api/pages/pg_routesvis002/visibility", new { visibility = "public" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        Pages.LastVisibility.ShouldBe(Visibility.Public);
        Pages.LastConfirm.ShouldBe(false);
    }

    [Test]
    public async Task SetVisibility_WhenVisibilityIsLeftOut_ShouldBe400()
    {
        var response = await Client.PutAsJsonAsync("/api/pages/pg_routesvis003/visibility", new { confirm = true });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        Pages.Calls().ShouldNotContain("SetVisibility pg_routesvis003");
    }

    [Test]
    public async Task Delete_WhenCalled_ShouldAnswer204()
    {
        var response = await Client.DeleteAsync("/api/pages/pg_routesdel001");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        Pages.Calls().ShouldContain("Delete pg_routesdel001");
        Pages.MissingIn.ShouldBe(3);
    }

    [Test]
    public async Task Duplicate_WhenCalled_ShouldAnswer201WithTheEditorView()
    {
        var response = await Client.PostAsync("/api/pages/pg_routesdup001/duplicate", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        JsonShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonElement>(), PageScreenShapes.EDITOR_FILE, PageScreenShapes.Editor);
        Pages.Calls().ShouldContain("Duplicate pg_routesdup001");
    }

    [TestCase("GET", "/api/pages")]
    [TestCase("GET", "/api/pages/pg_signedout001")]
    [TestCase("PUT", "/api/pages/pg_signedout001/visibility")]
    [TestCase("DELETE", "/api/pages/pg_signedout001")]
    [TestCase("POST", "/api/pages/pg_signedout001/duplicate")]
    public async Task Call_WhenSignedOut_ShouldBe401(string method, string path)
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        var response = await anonymous.SendAsync(new HttpRequestMessage(new HttpMethod(method), path));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        Pages.Calls().ShouldNotContain(call => call.Contains("pg_signedout001"));
    }

    [TestCase("/api/pages")]
    [TestCase("/api/pages/pg_pending0001")]
    public async Task Get_WhenPending_ShouldBe403(string path)
    {
        using var pending = ClientFor(TestUser.NewPending());

        var response = await pending.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("pending_approval");
        Pages.Calls().ShouldNotContain(call => call.Contains("pg_pending0001"));
    }

    // Every number in a sample is worked out from the sample's own data: a length is its text's length, the editor's counts
    // match its lists, and the list's first row is the editor's page.
    [Test]
    public void Samples_WhenRead_ShouldHaveLengthsEqualToTheirText()
    {
        var editor = PageScreenShapes.Sample<PageEditorView>(PageScreenShapes.EDITOR_FILE);
        var list = PageScreenShapes.Sample<PagesView>(PageScreenShapes.LIST_FILE);

        var row = list.Pages.Single(page => page.Id == editor.Id);
        row.Length.ShouldBe(editor.Text.Length);
        row.Files.ShouldBe(editor.Files.Count);
        row.Name.ShouldBe(editor.Name);
        row.ShortName.ShouldBe(editor.ShortName);
        row.Purpose.ShouldBe(editor.Purpose);
        row.Visibility.ShouldBe(editor.Visibility);
        row.UsedIn.Playbooks.ShouldBe(editor.UsedIn.Yours.Count + editor.UsedIn.Others);
        row.UsedIn.Yours.ShouldBe(editor.UsedIn.Yours.Count);
        list.Pages.Select(page => page.Id).Distinct().Count().ShouldBe(list.Pages.Count);
        list.Pages.All(page => page.UsedIn.Yours <= page.UsedIn.Playbooks).ShouldBeTrue();
        // Other people's pages come first in the sample (JsonShape needs a non-null first owner), all public; then Sam's two.
        list.Pages.Take(3).All(page => page.Owner != null && page.Visibility == Visibility.Public).ShouldBeTrue();
        list.Pages.Skip(3).All(page => page.Owner == null).ShouldBeTrue();
        list.Pages.Skip(3).Select(page => page.Visibility).ShouldBe([Visibility.Public, Visibility.Private]);
        editor.Url.ShouldBe($"https://{editor.Server}/playbooks/pages/{editor.Id}");
    }
}
