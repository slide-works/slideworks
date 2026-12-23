using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Look.Manifest;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Render.Draft;

// POST /api/render/draft and what a Draft token opens (SW-1600 C3). Tokens come from try_page where the test is about a
// real preview, and from IRenderTokens where it is about a token that should open nothing.
[TestFixture]
[CancelAfter(60000)]
public class DraftRenderTests : ApiTestFixture
{
    private const string QUOTE = """{"quote":"Ship it","attribution":"Sam Rivera"}""";

    [Test]
    public async Task Draft_WhenSlidesFit_ShouldAnswerThePlayView()
    {
        var token = await TryPageTokenAsync();

        var (status, body) = await PostAsync(token, Body($$"""{"layout":"quote","slots":{{QUOTE}},"notes":"Pause here","part":2}""", """{"layout":"join","slots":{}}""",
            """{"layout":"poll","slots":{"question":"Which first?","options":["Speed","Cost"]}}""", """{"layout":"qa","slots":{}}"""));

        status.ShouldBe(HttpStatusCode.OK, body.GetRawText());
        body.GetProperty("refused").GetArrayLength().ShouldBe(0, body.GetRawText());
        var view = body.GetProperty("view");
        view.GetProperty("title").GetString().ShouldBe("Q3 roadmap");
        view.GetProperty("isOwner").GetBoolean().ShouldBeFalse();
        view.GetProperty("join").GetProperty("live").GetBoolean().ShouldBeFalse();
        view.GetProperty("look").GetProperty("templateRef").GetString().ShouldBe("talk");
        var slides = view.GetProperty("slides").EnumerateArray().ToList();
        slides.Select(s => s.GetProperty("number").GetInt32()).ShouldBe([1, 2, 3, 4]);
        slides[0].GetProperty("slots").GetProperty("quote").GetString().ShouldBe("Ship it");
        slides[0].GetProperty("part").ValueKind.ShouldBe(JsonValueKind.Null);
        body.GetRawText().ShouldNotContain("Pause here");
    }

    [Test]
    public async Task Draft_WhenASlideDoesNotFit_ShouldRefuseOnlyThatSlide()
    {
        var tooLong = new string('w', 2000);

        var (status, body) = await PostAsync(Token(), Body(
            $$"""{"layout":"quote","slots":{{QUOTE}}}""",
            $$$"""{"layout":"quote","slots":{"quote":"{{{tooLong}}}","attribution":"Sam Rivera"}}""",
            """{"layout":"no-such-layout","slots":{}}""",
            $$"""{"layout":"quote","slots":{{QUOTE}},"surface":"plaid"}""",
            """{"layout":"quote","slots":{"quote":"\ud800","attribution":"Sam Rivera"}}""",
            $$$"""{"layout":"quote","slots":{{{QUOTE}}},"notes":"{{{new string('n', 4001)}}}"}"""));

        status.ShouldBe(HttpStatusCode.OK, body.GetRawText());
        body.GetProperty("view").GetProperty("slides").EnumerateArray().Select(s => s.GetProperty("number").GetInt32()).ShouldBe([1]);
        var refused = body.GetProperty("refused").EnumerateArray().ToList();
        refused.Select(r => r.GetProperty("number").GetInt32()).ShouldBe([2, 3, 4, 5, 6]);
        refused[0].GetProperty("error").GetString()!.ShouldContain("quote");
        refused[1].GetProperty("layout").GetString().ShouldBe("no-such-layout");
        refused[3].GetProperty("error").GetString()!.ShouldStartWith("slots");
        refused[4].GetProperty("error").GetString().ShouldBe("notes: at most 4000 characters");
    }

    [Test]
    public async Task Draft_WhenAnImageIsNotListed_ShouldRefuseThatSlideByName()
    {
        const string Listed = """{"layout":"image","slots":{"headline":"Numbers","image":{"image":"chart one.png","alt":"A chart"}}}""";
        const string Missing = """{"layout":"image","slots":{"headline":"Numbers","image":{"image":"gone.png","alt":"A chart"}}}""";

        var (status, body) = await PostAsync(Token(), Body([Listed, Missing], ["chart one.png"]));

        status.ShouldBe(HttpStatusCode.OK, body.GetRawText());
        var slide = body.GetProperty("view").GetProperty("slides").EnumerateArray().ShouldHaveSingleItem();
        slide.GetProperty("slots").GetProperty("image").GetProperty("image").GetString().ShouldBe("chart one.png");
        var refusal = body.GetProperty("refused").EnumerateArray().ShouldHaveSingleItem();
        refusal.GetProperty("error").GetString().ShouldBe("image.image: unknown image gone.png");
    }

    [Test]
    public async Task Draft_WhenTheTokenIsNotForThisTemplateAndVersion_ShouldBe404()
    {
        var tokens = Factory.Services.GetRequiredService<IRenderTokens>();
        var body = Body($$"""{"layout":"quote","slots":{{QUOTE}}}""");
        string?[] wrong =
        [
            null,
            tokens.Issue(DraftSubject.Of("incident", 0), RenderPurpose.Draft),
            tokens.Issue(DraftSubject.Of("talk", 1), RenderPurpose.Draft),
            tokens.Issue(DraftSubject.Of("talk", 0), RenderPurpose.Preview),
        ];
        foreach (var token in wrong)
        {
            var (status, answer) = await PostAsync(token, body);
            status.ShouldBe(HttpStatusCode.NotFound);
            answer.GetProperty("error").GetString().ShouldBe("Preview not found");
        }

        var expiring = Token();
        Clock.Advance(TimeSpan.FromMinutes(59));
        (await PostAsync(expiring, body)).Status.ShouldBe(HttpStatusCode.OK);
        Clock.Advance(TimeSpan.FromMinutes(2));
        (await PostAsync(expiring, body)).Status.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Draft_WhenCalled_ShouldChangeNoRowCounts()
    {
        var token = Token();
        var before = await RowCountsAsync();

        (await PostAsync(token, Body($$"""{"layout":"quote","slots":{{QUOTE}}}"""))).Status.ShouldBe(HttpStatusCode.OK);

        (await RowCountsAsync()).ShouldBe(before);
    }

    [Test]
    public async Task Draft_WhenThereAreOver60Slides_ShouldRefuse()
    {
        var slide = $$"""{"layout":"quote","slots":{{QUOTE}}}""";

        var (status, body) = await PostAsync(Token(), Body(Enumerable.Repeat(slide, 61).ToArray()));

        status.ShouldBe(HttpStatusCode.BadRequest);
        body.GetProperty("error").GetString().ShouldBe("slides: at most 60");
        (await PostAsync(Token(), Body(Enumerable.Repeat(slide, 60).ToArray()))).Status.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Draft_WhenTheBodyIsOver2Mb_ShouldBe413()
    {
        var big = $$$"""{"layout":"quote","slots":{{{QUOTE}}},"notes":"{{{new string('n', 2 * 1024 * 1024)}}}"}""";

        var (status, _) = await PostAsync(Token(), Body(big));

        status.ShouldBe(HttpStatusCode.RequestEntityTooLarge);
    }

    [Test]
    public async Task Draft_WhenTheTemplateIsPrivateWithItsOwnFiles_ShouldDrawItAndOpenOnlyThoseFiles()
    {
        var (template, font, logo, unused) = await TemplateWithFilesAsync();
        var (other, otherFont, _, _) = await TemplateWithFilesAsync();
        var deck = await CreateDeckAsync();
        var image = await UploadImageAsync(deck);
        var token = await TryPageTokenAsync(template);

        var (status, body) = await PostAsync(token, Body([$$"""{"layout":"quote","slots":{{QUOTE}}}"""], [], template, 1));

        status.ShouldBe(HttpStatusCode.OK, body.GetRawText());
        var look = body.GetProperty("view").GetProperty("look");
        look.GetProperty("fonts")[0].GetProperty("url").GetString().ShouldBe($"/api/templates/{template}/assets/{font}");
        look.GetProperty("logos").GetProperty("light").GetString().ShouldBe($"/api/templates/{template}/assets/{logo}");

        using var headless = ClientFor(TestUser.Anonymous);
        headless.DefaultRequestHeaders.Add(RenderController.TOKEN_HEADER, token);
        (await headless.GetAsync($"/api/templates/{template}/assets/{font}")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await headless.GetAsync($"/api/templates/{template}/assets/{logo}")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await headless.GetAsync($"/api/templates/{template}/assets/{unused}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await headless.GetAsync($"/api/templates/{other}/assets/{otherFont}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await headless.GetAsync($"/api/images/{image}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await headless.GetAsync($"/api/render/{deck}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Session_WhenTheDraftTokenIsForTheSubject_ShouldSetACookieThatOpensTheFiles()
    {
        var (template, font, _, _) = await TemplateWithFilesAsync();
        var token = await TryPageTokenAsync(template);
        using var headless = ClientFor(TestUser.Anonymous);
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/render/{Uri.EscapeDataString(DraftSubject.Of(template, 1))}/session");
        request.Headers.Add(RenderController.TOKEN_HEADER, token);

        using var session = await headless.SendAsync(request);
        using var asset = new HttpRequestMessage(HttpMethod.Get, $"/api/templates/{template}/assets/{font}");
        asset.Headers.Add("Cookie", $"sw_render={token}");

        session.IsSuccessStatusCode.ShouldBeTrue(await session.Content.ReadAsStringAsync());
        session.Headers.GetValues("Set-Cookie").ShouldContain(cookie => cookie.StartsWith("sw_render=", StringComparison.Ordinal));
        (await headless.SendAsync(asset)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [TestCase(RenderPurpose.Preview)]
    [TestCase(RenderPurpose.Card)]
    [TestCase(RenderPurpose.Print)]
    [TestCase(RenderPurpose.Speaker)]
    public async Task Draft_WhenADeckPurposeTokenIsForTheSubject_ShouldOpenNeitherSessionNorFiles(RenderPurpose purpose)
    {
        var (template, font, _, _) = await TemplateWithFilesAsync();
        var token = Factory.Services.GetRequiredService<IRenderTokens>().Issue(DraftSubject.Of(template, 1), purpose);

        var (status, body) = await StartSessionAsync(DraftSubject.Of(template, 1), token);
        using var headless = ClientFor(TestUser.Anonymous);
        headless.DefaultRequestHeaders.Add(RenderController.TOKEN_HEADER, token);
        using var asset = await headless.GetAsync($"/api/templates/{template}/assets/{font}");

        status.ShouldBe(HttpStatusCode.NotFound);
        body.GetProperty("error").GetString().ShouldBe("Preview not found");
        asset.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Session_WhenTheDraftTokenHasExpired_ShouldSayThePreviewIsNotFound()
    {
        var token = Token();
        Clock.Advance(TimeSpan.FromMinutes(61));

        var (status, body) = await StartSessionAsync(DraftSubject.Of("talk", 0), token);

        status.ShouldBe(HttpStatusCode.NotFound);
        body.GetProperty("error").GetString().ShouldBe("Preview not found");
    }

    [Test]
    public async Task Draft_WhenADraftTokenIsForADeckId_ShouldOpenNothingOfTheDeck()
    {
        var deck = await CreateDeckAsync();
        var image = await UploadImageAsync(deck);
        var token = Factory.Services.GetRequiredService<IRenderTokens>().Issue(deck, RenderPurpose.Draft);
        using var headless = ClientFor(TestUser.Anonymous);
        headless.DefaultRequestHeaders.Add(RenderController.TOKEN_HEADER, token);

        var (status, _) = await StartSessionAsync(deck, token);

        status.ShouldBe(HttpStatusCode.NotFound);
        (await headless.GetAsync($"/api/images/{image}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await headless.GetAsync($"/api/render/{deck}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase("""{}""")]
    [TestCase("""{"template":"talk","version":0,"title":"","slides":[],"images":[]}""")]
    [TestCase("""{"template":"talk","version":0,"title":null,"slides":null,"images":null}""")]
    public async Task Draft_WhenTheBodyHasGapsAndNoToken_ShouldBe404(string json)
    {
        var (status, body) = await PostAsync(null, json);

        status.ShouldBe(HttpStatusCode.NotFound, body.GetRawText());
        body.GetProperty("error").GetString().ShouldBe("Preview not found");
    }

    [TestCase("""{"template":"talk","version":0,"slides":[{"layout":"join","slots":{}}]}""", "title: required")]
    [TestCase("""{"template":"talk","version":0,"title":"","slides":[{"layout":"join","slots":{}}],"images":[]}""", "title: required")]
    [TestCase("""{"template":"talk","version":0,"title":"Q3 roadmap"}""", "slides: at least 1")]
    public async Task Draft_WhenTheBodyHasGaps_ShouldSayWhich(string json, string error)
    {
        var (status, body) = await PostAsync(Token(), json);

        status.ShouldBe(HttpStatusCode.BadRequest, body.GetRawText());
        body.GetProperty("error").GetString().ShouldBe(error);
    }

    [TestCase("""{"layout":"quote","slots":{"\ud800":"x","quote":"Ship it"}}""")]
    [TestCase("""{"layout":"image","slots":{"headline":"Numbers","image":{"image":"\ud800","alt":"A chart"}}}""")]
    [TestCase("""{"layout":"image","slots":{"headline":"Numbers","image":{"image":"   ","alt":"A chart"}}}""")]
    [TestCase("""{"layout":"image","slots":{"headline":"Numbers","image":{"image":"a\nb.png","alt":"A chart"}}}""")]
    [TestCase("""{"layout":"quote","slots":{"quote":"Ship it","attribution":"Sam Rivera"},"surface":"\ud800"}""")]
    [TestCase("null")]
    public async Task Draft_WhenOneSlideIsMalformed_ShouldRefuseOnlyThatSlide(string slide)
    {
        var (status, body) = await PostAsync(Token(), Body([$$"""{"layout":"quote","slots":{{QUOTE}}}""", slide], ["   ", "a\nb.png"]));

        status.ShouldBe(HttpStatusCode.OK, body.GetRawText());
        body.GetProperty("view").GetProperty("slides").GetArrayLength().ShouldBe(1);
        body.GetProperty("refused").EnumerateArray().ShouldHaveSingleItem().GetProperty("number").GetInt32().ShouldBe(2);
    }

    private async Task<(HttpStatusCode Status, JsonElement Body)> StartSessionAsync(string subject, string token)
    {
        using var headless = ClientFor(TestUser.Anonymous);
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/render/{Uri.EscapeDataString(subject)}/session");
        request.Headers.Add(RenderController.TOKEN_HEADER, token);
        using var response = await headless.SendAsync(request);
        return (response.StatusCode, await response.Content.ReadFromJsonAsync<JsonElement>());
    }

    private string Token(string template = "talk", int version = 0)
        => Factory.Services.GetRequiredService<IRenderTokens>().Issue(DraftSubject.Of(template, version), RenderPurpose.Draft);

    private async Task<string> TryPageTokenAsync(string? template = null)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "try_page", JsonSerializer.Serialize(new { text = "Words.", template }));
        var url = result.GetProperty("structuredContent").GetProperty("renderUrl").GetString()!;
        return url.Split("#token=")[1].Split('&')[0];
    }

    private static string Body(params string[] slides) => Body(slides, []);

    private static string Body(string[] slides, string[] images, string template = "talk", int version = 0)
        => $$"""{"template":"{{template}}","version":{{version}},"title":"Q3 roadmap","slides":[{{string.Join(',', slides)}}],"images":{{JsonSerializer.Serialize(images)}}}""";

    private async Task<(HttpStatusCode Status, JsonElement Body)> PostAsync(string? token, string json)
    {
        using var headless = ClientFor(TestUser.Anonymous);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/render/draft") { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        if (token is not null)
        {
            request.Headers.Add(RenderController.TOKEN_HEADER, token);
        }
        using var response = await headless.SendAsync(request);
        return (response.StatusCode, await response.Content.ReadFromJsonAsync<JsonElement>());
    }

    private async Task<string> RowCountsAsync()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var counts = new List<string>();
        foreach (var table in db.Model.GetEntityTypes().Select(t => t.GetTableName()).OfType<string>().Distinct().Order(StringComparer.Ordinal))
        {
            var count = await db.Database.SqlQueryRaw<long>(string.Concat("SELECT COUNT(*) AS \"Value\" FROM \"", table, "\"")).SingleAsync();
            counts.Add($"{table}={count}");
        }
        return string.Join(',', counts);
    }

    private async Task<string> CreateDeckAsync()
    {
        using var response = await Client.PostAsJsonAsync("/api/decks", new { title = "Q3 roadmap" });
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    private async Task<string> UploadImageAsync(string deck)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        return await Images.ImageSeed.UploadAsync(agent, Factory, deck, SampleImage.Png());
    }

    // A private template at version 1 whose manifest uses an uploaded font and logo; unused is a file it holds and does not use.
    private async Task<(string Template, string Font, string Logo, string Unused)> TemplateWithFilesAsync()
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, """{"name":"Northwind"}""");
        var font = await UploadAssetAsync(template, "font", "head.woff2", FontFixtures.Normal());
        var logo = await UploadAssetAsync(template, "logo", "mark.svg", Svg(10));
        var unused = await UploadAssetAsync(template, "logo", "old.svg", Svg(20));
        var sample = ManifestJson.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "..", "template-manifest.sample.json"))).Manifest!;
        var manifest = sample with
        {
            Fonts = [sample.Fonts[0] with { File = font }],
            Logos = sample.Logos with { Light = logo, Dark = null },
            TitleArt = sample.TitleArt with { Kind = "none", File = null },
            CustomLayouts = [],
        };
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.TemplateVersions.Add(new TemplateVersion
        {
            TemplateId = template,
            Version = 1,
            ManifestJson = ManifestJson.Write(manifest),
            PublishedAt = Clock.GetUtcNow(),
        });
        await db.SaveChangesAsync();
        return (template, font, logo, unused);
    }

    private async Task<string> UploadAssetAsync(string template, string kind, string fileName, byte[] bytes)
    {
        using var start = await Client.PostAsJsonAsync($"/api/templates/{template}/assets", new { kind, fileName, rightsConfirmed = true });
        start.IsSuccessStatusCode.ShouldBeTrue(await start.Content.ReadAsStringAsync());
        var url = (await start.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("uploadUrl").GetString()!;
        using var content = new ByteArrayContent(bytes);
        using var put = await Client.PutAsync(new Uri(url).PathAndQuery, content);
        put.IsSuccessStatusCode.ShouldBeTrue(await put.Content.ReadAsStringAsync());
        return (await put.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("assetId").GetString()!;
    }

    private static byte[] Svg(int width)
        => Encoding.UTF8.GetBytes($"""<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="10"><rect width="{width}" height="10"/></svg>""");
}
