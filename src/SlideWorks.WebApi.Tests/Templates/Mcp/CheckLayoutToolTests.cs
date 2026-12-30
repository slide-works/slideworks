using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Templates.Layouts;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Templates.Mcp;

// check_layout (SW-2074), and what the template tools say about a layout that waits for its review. The compiler is the
// real one and the drawing is FakeDraftEngine's, shared by the fixture, so the tests do not run in parallel.
[TestFixture]
[NonParallelizable]
public class CheckLayoutToolTests : ApiTestFixture
{
    private static readonly LayoutFinding OUTSIDE = new("safeArea", "maximum", "line", new LayoutBox(120, 150, 1800, 1204), "line at x 120–1800, y 150–1204");

    private FakeDraftEngine Engine => Factory.Services.GetRequiredService<FakeDraftEngine>();

    [TearDown]
    public void DrawAgain()
    {
        Engine.ThrowOnDraw = null;
        Engine.Measurement = new([], []);
    }

    [Test]
    public async Task CheckLayout_WhenTheDraftsLayoutLeavesTheSafeArea_ShouldReturnTheFindingItsBoxAndThePicture()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var id = await CreateAsync();
        await ListLayoutAsync(id, "one-line");
        Engine.Measurement = new([OUTSIDE], ["state: late"]);

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "check_layout", $$"""{"template":"{{id}}","layout":"one-line"}""");

        var content = result.GetProperty("structuredContent");
        content.GetProperty("layout").GetString().ShouldBe("one-line");
        content.GetProperty("uploaded").GetBoolean().ShouldBeTrue();
        content.GetProperty("approved").GetBoolean().ShouldBeFalse();
        content.GetProperty("measured").GetBoolean().ShouldBeTrue();
        content.GetProperty("passed").GetBoolean().ShouldBeFalse();
        var finding = content.GetProperty("findings").EnumerateArray().ShouldHaveSingleItem();
        finding.GetProperty("check").GetString().ShouldBe("safeArea");
        finding.GetProperty("render").GetString().ShouldBe("maximum");
        finding.GetProperty("element").GetString().ShouldBe("line");
        finding.GetProperty("box").GetProperty("bottom").GetInt32().ShouldBe(1204);
        finding.GetProperty("message").GetString().ShouldBe(OUTSIDE.Message);
        content.GetProperty("not_checked").EnumerateArray().Select(v => v.GetString()).ShouldBe(["state: late"]);
        content.GetProperty("review_url").GetString().ShouldBe(ReviewUrl(id, "one-line"));
        result.GetProperty("content").EnumerateArray().Select(block => block.GetProperty("type").GetString()).ShouldBe(["text", "image"]);
    }

    [Test]
    public async Task CheckLayout_WhenGivenADocument_ShouldDrawItInTheDraftAndStoreNothing()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var id = await CreateAsync();

        var (isError, content) = await agent.CallToolAsync("check_layout", new { template = id, document = Document("tried") });

        isError.ShouldBeFalse(content.ToString());
        content.GetProperty("layout").GetString().ShouldBe("tried");
        content.GetProperty("uploaded").GetBoolean().ShouldBeFalse();
        content.GetProperty("passed").GetBoolean().ShouldBeTrue();
        content.GetProperty("review_url").ValueKind.ShouldBe(JsonValueKind.Null);
        var drawn = Engine.Layouts[^1];
        drawn.TemplateId.ShouldBe(id);
        var subject = JsonDocument.Parse(drawn.SubjectJson).RootElement;
        subject.GetProperty("draft").GetProperty("manifest").GetProperty("label").GetString().ShouldBe("Mine");
        subject.GetProperty("review").GetProperty("name").GetString().ShouldBe("tried");
        subject.GetProperty("review").GetProperty("maximum").GetProperty("headline").GetString().ShouldNotBeNull().Length.ShouldBe(40);
        (await AssetCountAsync(id)).ShouldBe(0);
    }

    [Test]
    public async Task CheckLayout_WhenTheUploadWouldRefuseTheDocument_ShouldNameEveryFindingAndDrawNothing()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var id = await CreateAsync();
        var before = Engine.Layouts.Count;

        var (isError, content) = await agent.CallToolAsync("check_layout", new { template = id, document = Document("tried", ".line { color: #ff0000; }") });

        isError.ShouldBeFalse(content.ToString());
        content.GetProperty("passed").GetBoolean().ShouldBeFalse();
        content.GetProperty("measured").GetBoolean().ShouldBeFalse();
        content.GetProperty("refused").EnumerateArray().ShouldNotBeEmpty();
        content.GetProperty("refused")[0].GetProperty("path").GetString().ShouldNotBeNull().ShouldStartWith("layout.css");
        Engine.Layouts.Count.ShouldBe(before);
    }

    [Test]
    public async Task CheckLayout_WhenTheServerCannotDraw_ShouldNotReadAsAPass()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var id = await CreateAsync();
        Engine.ThrowOnDraw = new RendererUnavailableException("Chromium failed to start: secret path");

        var (_, content) = await agent.CallToolAsync("check_layout", new { template = id, document = Document("tried") });

        content.GetProperty("passed").GetBoolean().ShouldBeFalse();
        content.GetProperty("measured").GetBoolean().ShouldBeFalse();
        var error = content.GetProperty("error").GetString().ShouldNotBeNull();
        error.ShouldStartWith("The layout was not measured: ");
        error.ShouldNotContain("secret path");
    }

    [Test]
    public async Task CheckLayout_WhenTheCallIsWrong_ShouldSayHow()
    {
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var id = await CreateAsync();
        await ListLayoutAsync(id, "one-line");

        var (neitherError, neither) = await sam.CallToolAsync("check_layout", new { template = id });
        var (bothError, _) = await sam.CallToolAsync("check_layout", new { template = id, layout = "one-line", document = Document("tried") });
        var (unknownError, unknown) = await sam.CallToolAsync("check_layout", new { template = id, layout = "two-lines" });
        var (foreignError, _) = await alex.CallToolAsync("check_layout", new { template = id, layout = "one-line" });

        neitherError.ShouldBeTrue();
        neither.GetString().ShouldNotBeNull().ShouldStartWith("layout: give either layout");
        bothError.ShouldBeTrue();
        unknownError.ShouldBeTrue();
        unknown.GetString().ShouldBe("No layout 'two-lines'. The draft's custom layouts are: one-line.");
        foreignError.ShouldBeTrue();
    }

    [Test]
    public async Task TemplateTools_WhenALayoutWaitsForReview_ShouldLinkToItsReviewPage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var id = await CreateAsync();
        var asset = await ListLayoutAsync(id, "one-line");

        var (_, updated) = await agent.CallToolAsync("update_template", new { template = id, manifest = new { purpose = "Changed." } });
        var (_, read) = await agent.CallToolAsync("get_template", new { template = id });
        var (_, refused) = await agent.CallToolAsync("publish_template", new { template = id });

        LayoutsDetail(updated).ShouldContain(ReviewUrl(id, "one-line"));
        var layout = read.GetProperty("layouts").EnumerateArray().ShouldHaveSingleItem();
        layout.GetProperty("name").GetString().ShouldBe("one-line");
        layout.GetProperty("asset").GetString().ShouldBe(asset);
        layout.GetProperty("approved").GetBoolean().ShouldBeFalse();
        layout.GetProperty("review_url").GetString().ShouldBe(ReviewUrl(id, "one-line"));
        refused.GetString().ShouldNotBeNull().ShouldContain(ReviewUrl(id, "one-line"));

        using var approve = await Client.PostAsJsonAsync($"/api/templates/{id}/layouts/one-line/approve", new { asset, overflow = Array.Empty<string>(), contrast = Array.Empty<string>() });
        approve.IsSuccessStatusCode.ShouldBeTrue(await approve.Content.ReadAsStringAsync());
        var (_, approved) = await agent.CallToolAsync("get_template", new { template = id });
        approved.GetProperty("layouts")[0].GetProperty("approved").GetBoolean().ShouldBeTrue();
        LayoutsDetail(approved).ShouldNotContain("http");
    }

    [Test]
    public async Task UploadAsset_WhenItIsALayout_ShouldSayHowFullTheReviewDrawsIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var id = await CreateAsync();

        var (_, layout) = await agent.CallToolAsync("upload_asset", new { template = id, kind = "layout", filename = "layout.json" });
        var (_, font) = await agent.CallToolAsync("upload_asset", new { template = id, kind = "font", filename = "a.woff2" });

        layout.GetProperty("maximum").GetString().ShouldBe(LayoutMaximum.TEXT);
        font.TryGetProperty("maximum", out _).ShouldBeFalse();
    }

    // The token the server's browser holds opens the files the draft names, and no others.
    [Test]
    public async Task Asset_WhenTheTokenIsForTheDraft_ShouldOpenOnlyTheFilesTheDraftNames()
    {
        var id = await CreateAsync();
        var used = await UploadAsync(id, "logo", "mark.svg", Svg(10));
        var unused = await UploadAsync(id, "logo", "old.svg", Svg(20));
        await ChangeManifestAsync(id, manifest => manifest["logos"] = new JsonObject { ["light"] = used, ["showOnDark"] = false });
        var tokens = Factory.Services.GetRequiredService<IRenderTokens>();

        using var draft = Headless(tokens.Issue(DraftSubject.Of(id, 0), RenderPurpose.Draft));
        using var version = Headless(tokens.Issue(DraftSubject.Of(id, 1), RenderPurpose.Draft));

        ((int)(await draft.GetAsync($"/api/templates/{id}/assets/{used}")).StatusCode).ShouldBe(200);
        ((int)(await draft.GetAsync($"/api/templates/{id}/assets/{unused}")).StatusCode).ShouldBe(404);
        ((int)(await version.GetAsync($"/api/templates/{id}/assets/{used}")).StatusCode).ShouldBe(404);
    }

    private static string ReviewUrl(string id, string name) => $"{TestAppFactory.PUBLIC_URL}/templates/{id}/layouts/{name}";

    private static string LayoutsDetail(JsonElement result)
        => result.GetProperty("checks").EnumerateArray().Single(c => c.GetProperty("check").GetString() == "layouts").GetProperty("detail").GetString()!;

    private static object Document(string name, string css = ".line { font-size: 40px; }") => new
    {
        markup = """<p class="line" data-slot="headline"></p>""",
        css,
        slots = new { name, description = "One line.", surface = "light", slots = new { headline = new { type = "text", max = 40 } } },
    };

    private HttpClient Headless(string token)
    {
        var client = ClientFor(TestUser.Anonymous);
        client.DefaultRequestHeaders.Add(RenderController.TOKEN_HEADER, token);
        return client;
    }

    private async Task<string> CreateAsync()
    {
        using var response = await Client.PostAsJsonAsync("/api/templates", new { basedOn = "talk", name = "Mine" });
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    private async Task<string> ListLayoutAsync(string id, string name)
    {
        var asset = await UploadAsync(id, "layout", "layout.json", JsonSerializer.SerializeToUtf8Bytes(Document(name)));
        await ChangeManifestAsync(id, manifest => manifest["customLayouts"] = new JsonArray(new JsonObject { ["name"] = name, ["file"] = asset }));
        return asset;
    }

    private async Task ChangeManifestAsync(string id, Action<JsonNode> change)
    {
        var editor = await Client.GetFromJsonAsync<JsonElement>($"/api/templates/{id}");
        var manifest = JsonNode.Parse(editor.GetProperty("manifest").GetRawText())!;
        change(manifest);
        using var put = await Client.PutAsJsonAsync($"/api/templates/{id}", new { manifest, revision = editor.GetProperty("revision").GetInt32() });
        put.IsSuccessStatusCode.ShouldBeTrue(await put.Content.ReadAsStringAsync());
    }

    private async Task<string> UploadAsync(string id, string kind, string fileName, byte[] bytes)
    {
        using var start = await Client.PostAsJsonAsync($"/api/templates/{id}/assets", new { kind, fileName, rightsConfirmed = false });
        var url = (await start.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("uploadUrl").GetString()!;
        using var content = new ByteArrayContent(bytes);
        using var put = await Client.PutAsync(new Uri(url).PathAndQuery, content);
        put.IsSuccessStatusCode.ShouldBeTrue(await put.Content.ReadAsStringAsync());
        return (await put.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("assetId").GetString()!;
    }

    private async Task<int> AssetCountAsync(string id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().TemplateAssets.CountAsync(a => a.TemplateId == id);
    }

    private static byte[] Svg(int width)
        => Encoding.UTF8.GetBytes($"""<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="10"><rect width="{width}" height="10"/></svg>""");
}
