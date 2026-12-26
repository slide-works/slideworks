using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.AcceptanceTests.Support;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-1630, end to end with the real server, the real draw.mjs and a real browser: an agent draws every kind of picture from
// the samples in image_guide and puts one on a slide; a run with files that are wrong draws the rest and says why; a code
// slide lights its focus one range at a time and prints with both lit; a template that brings its own font draws a chart
// and a diagram in that font. The script needs the playwright package, which it finds in the client's own node_modules
// (a folder beside the script links to it); nothing is installed.
public partial class Sw1630VisualsJourneyTests : AcceptanceTest
{
    private static readonly string[] KINDS =
    [
        "line", "before-after", "stacked", "slope", "heatmap", "waterfall", "small-multiples",
        "architecture", "sequence", "browser", "phones", "trace", "api", "code",
        "scatter", "box-plot", "confidence-interval",
    ];

    private const string FAMILY = "Agent Wide Sans";

    private const string CODE_TEXT =
        "public async Task<Rate> GetRateAsync(int hotelId, Stay stay)\n{\n    var key = Key(hotelId, stay);\n"
        + "    if (_cache.TryGetValue(key, out Rate? cached)) return cached;\n\n"
        + "    var quote = await _supplier.QuoteAsync(hotelId, stay);\n    _cache.Set(key, quote, TimeSpan.FromMinutes(5));\n    return quote;\n}";

    [Test]
    public async Task Pictures_WhenAnAgentDrawsEveryKind_ShouldEndUpOnASlide()
    {
        var dir = NewFolder("every-kind");
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deck = (await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Harbour rates {Guid.NewGuid():N}" })).GetProperty("deck").GetString()!;
        var general = (await AgentSeed.CallAsync(agent, "image_guide", new())).GetProperty("guide").GetString()!;
        KINDS.ToList().ForEach(kind => general.ShouldContain($"`{kind}`"));

        // The agent asks for each kind with the deck, and writes the sample the guide gives as the kind's own file.
        string? script = null;
        var sizes = SlotSizes();
        var expected = new Dictionary<string, (int Width, int Height)>();
        foreach (var kind in KINDS)
        {
            var guide = await AgentSeed.CallAsync(agent, "image_guide", new() { ["kind"] = kind, ["deck"] = deck });
            guide.GetProperty("script_name").GetString().ShouldBe("draw.mjs");
            script ??= guide.GetProperty("script").GetString()!;
            var sample = SampleOf(guide.GetProperty("guide").GetString()!, kind);
            var slot = sample["slot"]!.GetValue<string>();
            expected[kind] = (sizes[slot].Width * 2, sizes[slot].Height * 2);
            await WriteScreenshotsAsync(dir, sample);
            await File.WriteAllTextAsync(Path.Combine(dir, $"{kind}.json"), sample.ToJsonString());
        }

        var run = await RunScriptAsync(dir, script!, KINDS.Select(kind => $"{kind}.json").ToArray());

        run.Failed.ShouldBeEmpty(run.Out);
        run.Exit.ShouldBe(0, run.Err);
        run.Drawn.Count.ShouldBe(17, run.Out);
        foreach (var kind in KINDS)
        {
            var png = Path.Combine(dir, $"{kind}.png");
            File.Exists(png).ShouldBeTrue($"{kind}.png was not drawn: {run.Out}");
            AgentSeed.PngSize(await File.ReadAllBytesAsync(png)).ShouldBe(expected[kind], $"{kind} is not 2x its slot");
            var reported = run.Drawn.Single(d => d.GetProperty("file").GetString() == $"{kind}.json");
            (reported.GetProperty("width").GetInt32(), reported.GetProperty("height").GetInt32()).ShouldBe(expected[kind]);
        }

        // One of them goes up and onto an image slide, as the guide says.
        var rates = await File.ReadAllBytesAsync(Path.Combine(dir, "line.png"));
        var started = await AgentSeed.CallAsync(agent, "upload_images", new()
        {
            ["deck"] = deck,
            ["files"] = new[] { new { name = "line.png", contentType = "image/png" } },
        });
        var item = started.GetProperty("images")[0];
        using (var http = new HttpClient())
        using (var content = new ByteArrayContent(rates))
        {
            content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            using var put = await http.PutAsync(item.GetProperty("uploadUrl").GetString()!, content);
            put.IsSuccessStatusCode.ShouldBeTrue(await put.Content.ReadAsStringAsync());
        }
        await AgentSeed.CallAsync(agent, "add_slide", new()
        {
            ["deck"] = deck,
            ["layout"] = "image",
            ["slots"] = new
            {
                headline = "Migration is 11 points behind plan",
                image = new { image = item.GetProperty("image").GetString(), alt = "Line chart of services migrated, July to December: 12% rising to 71%, behind a plan that reaches 80%" },
            },
        });

        var preview = await AgentSeed.CallAsync(agent, "preview_deck", new() { ["deck"] = deck, ["slides"] = new[] { 1 } });
        var shot = await PreviewOfSlideOneAsync(preview);
        await File.WriteAllBytesAsync(Path.Combine(Scratch(), "w3a-slide-preview.png"), shot.Png);
        shot.ImageWidth.ShouldBe(3360, "the uploaded picture arrives at its own size, not shrunk");
        AgentSeed.PngSize(shot.Png).ShouldBe((1920, 1080));
    }

    [Test]
    public async Task Pictures_WhenSomeFilesAreWrong_ShouldDrawTheRestAndSayWhy()
    {
        var dir = NewFolder("some-wrong");
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deck = (await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Harbour trouble {Guid.NewGuid():N}" })).GetProperty("deck").GetString()!;
        var script = (await AgentSeed.CallAsync(agent, "image_guide", new() { ["kind"] = "heatmap", ["deck"] = deck })).GetProperty("script").GetString()!;
        var good = SampleOf((await AgentSeed.CallAsync(agent, "image_guide", new() { ["kind"] = "heatmap", ["deck"] = deck })).GetProperty("guide").GetString()!, "heatmap");
        var browser = SampleOf((await AgentSeed.CallAsync(agent, "image_guide", new() { ["kind"] = "browser", ["deck"] = deck })).GetProperty("guide").GetString()!, "browser");
        var shot = browser["data"]!["image"]!.GetValue<string>();

        await File.WriteAllTextAsync(Path.Combine(dir, "good.json"), good.ToJsonString());
        // A screenshot that was never saved.
        await File.WriteAllTextAsync(Path.Combine(dir, "missing.json"), browser.ToJsonString());
        // A screenshot that is not an image at all.
        var broken = browser.DeepClone();
        broken["data"]!["image"] = "broken.png";
        await File.WriteAllBytesAsync(Path.Combine(dir, "broken.png"), Encoding.UTF8.GetBytes("this is not a picture"));
        await File.WriteAllTextAsync(Path.Combine(dir, "unreadable.json"), broken.ToJsonString());
        // A value that is not one of the choices.
        var wrong = good.DeepClone();
        wrong["slot"] = "huge";
        await File.WriteAllTextAsync(Path.Combine(dir, "wrong.json"), wrong.ToJsonString());
        // Three lines of 107 characters, in a slot that is 820 wide.
        var tooMuch = new JsonObject
        {
            ["kind"] = "code",
            ["slot"] = "column",
            ["surface"] = "light",
            ["data"] = new JsonObject { ["text"] = string.Join('\n', Enumerable.Repeat(new string('x', 107), 3)), ["language"] = "text" },
        };
        await File.WriteAllTextAsync(Path.Combine(dir, "toomuch.json"), tooMuch.ToJsonString());

        var run = await RunScriptAsync(dir, script, ["good.json", "missing.json", "unreadable.json", "wrong.json", "toomuch.json"]);

        run.Exit.ShouldBe(1, run.Out);
        run.Drawn.Select(d => d.GetProperty("file").GetString()).ShouldBe(["good.json"], run.Out);
        File.Exists(Path.Combine(dir, "good.png")).ShouldBeTrue();
        foreach (var name in new[] { "missing", "unreadable", "wrong", "toomuch" })
        {
            File.Exists(Path.Combine(dir, $"{name}.png")).ShouldBeFalse($"{name}.png should not exist");
        }
        var errors = run.Failed.ToDictionary(f => f.GetProperty("file").GetString()!, f => f.GetProperty("error").GetString()!);
        errors.Keys.Order().ShouldBe(["missing.json", "toomuch.json", "unreadable.json", "wrong.json"]);
        errors["missing.json"].ShouldBe($"images: \"{shot}\" is not beside missing.json");
        errors["unreadable.json"].ShouldBe("images: \"broken.png\" can't be read");
        errors["wrong.json"].ShouldBe("slot: use one of image, image-points, image-right, column");
        errors["toomuch.json"].ShouldBe("data.text: too much code for this picture: 3 lines, longest 107 characters");
    }

    [Test]
    public async Task CodeSlide_WhenPresentedAndPrinted_ShouldShowTheFocus()
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deck = (await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Rate cache {Guid.NewGuid():N}" }));
        var deckId = deck.GetProperty("deck").GetString()!;
        var slug = new Uri(deck.GetProperty("url").GetString()!).Segments[^1];

        // Code that is too long is refused in the sentence the layout gives, and no slide is made.
        var tooLong = string.Join('\n', Enumerable.Repeat(new string('x', 120), 12));
        var refused = await agent.CallToolAsync("add_slide", new Dictionary<string, object?>
        {
            ["deck"] = deckId,
            ["layout"] = "code",
            ["slots"] = new { headline = "Too long", code = new { text = tooLong, language = "text" } },
        });
        (refused.IsError ?? false).ShouldBeTrue();
        TextOf(refused).ShouldContain("too much code to read from the back of a room: 12 lines, longest 120 characters. Cut it to the lines that make the point");
        (await AgentSeed.CallAsync(agent, "get_deck", new() { ["deck"] = deckId })).GetProperty("slides").GetArrayLength().ShouldBe(0);

        await AgentSeed.CallAsync(agent, "add_slide", new()
        {
            ["deck"] = deckId,
            ["layout"] = "code",
            ["slots"] = new
            {
                headline = "A rate is cached for five minutes",
                code = new { text = CODE_TEXT, language = "csharp", file = "RateService.cs" },
                focus = new[] { new { from = 3, to = 4 }, new { from = 6, to = 7 } },
                reveal = "one-by-one",
            },
        });

        // In the player: nothing dimmed at first, then the first range, then both.
        await SignIn.AsAsync(Page, TestUser.Sam);
        var player = new PlayerPage(Page);
        await player.GotoAsync(deckId);
        await Expect(player.Count).ToHaveTextAsync("1 / 1");
        var code = new CodeSlide(player.Slide(1));
        await Expect(code.Window).ToHaveAttributeAsync("data-drawing", "done");
        await Expect(code.Lines).ToHaveCountAsync(9);
        Shows(await Eventually.ReadAsync(code.StateAsync, state => state.Lit.Length == 0), [], 0);

        await Page.Keyboard.PressAsync("ArrowRight");
        Shows(await Eventually.ReadAsync(code.StateAsync, state => state.Lit.Length == 2), [3, 4], 7);
        await Expect(code.Focus).ToHaveTextAsync("Lines 3 to 4");

        await Page.Keyboard.PressAsync("ArrowRight");
        Shows(await Eventually.ReadAsync(code.StateAsync, state => state.Lit.Length == 4), [3, 4, 6, 7], 5);
        await Expect(code.Focus).ToHaveTextAsync("Lines 3 to 4, lines 6 to 7");

        // In the PDF: one page, and the page the engine draws has both ranges lit.
        var deckPage = new DeckPage(Page);
        await deckPage.GotoAsync(deckId);
        await Expect(deckPage.SlideCount).ToBeVisibleAsync();
        var download = await deckPage.DownloadPdfAsync();
        download.SuggestedFilename.ShouldBe($"{slug}.pdf");
        var pdf = await File.ReadAllBytesAsync((await download.PathAsync()).ShouldNotBeNull());
        PdfPages.IsPdf(pdf).ShouldBeTrue();
        PdfPages.Count(pdf).ShouldBe(1);
        await File.WriteAllBytesAsync(Path.Combine(Scratch(), "w3a-code-slide.pdf"), pdf);

        var token = AcceptanceApp.Services.GetRequiredService<IRenderTokens>().Issue(deckId, RenderPurpose.Print);
        await using var printContext = await Browser.NewContextAsync(new() { BaseURL = AcceptanceApp.BaseUrl, ViewportSize = new() { Width = 1920, Height = 1080 } });
        var print = new PrintPage(await printContext.NewPageAsync());
        await print.GotoAsync(deckId, token);
        await Expect(print.Root).ToHaveAttributeAsync("data-ready", "true");
        var printed = new CodeSlide(print.Slide(1));
        Shows(await Eventually.ReadAsync(printed.StateAsync, state => state.Lit.Length == 4), [3, 4, 6, 7], 5);
        await Expect(printed.Focus).ToHaveTextAsync("Lines 3 to 4, lines 6 to 7");
        await print.Slide(1).ScreenshotAsync(new() { Path = Path.Combine(Scratch(), "w3a-pdf-page.png") });
    }

    [Test]
    public async Task CodeSlide_WhenAGuestFollowsOnAPhone_ShouldShowTheCode()
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deckId = (await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Rate cache phone {Guid.NewGuid():N}" })).GetProperty("deck").GetString()!;
        await AgentSeed.CallAsync(agent, "add_slide", new()
        {
            ["deck"] = deckId,
            ["layout"] = "code",
            ["slots"] = new
            {
                headline = "A rate is cached for five minutes",
                code = new { text = CODE_TEXT, language = "csharp", file = "RateService.cs" },
                focus = new[] { new { from = 3, to = 4 }, new { from = 6, to = 7 } },
                reveal = "one-by-one",
            },
        });
        await SignIn.AsAsync(Page, TestUser.Sam);
        var live = await Page.APIRequest.PostAsync($"/api/decks/{deckId}/live", new() { Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl } });
        live.Status.ShouldBe(200, await live.TextAsync());
        var code = JsonDocument.Parse(await live.TextAsync()).RootElement.GetProperty("code").GetString()!;

        var device = Playwright.Devices["iPhone 13"];
        await using var phone = await Browser.NewContextAsync(new(device) { BaseURL = AcceptanceApp.BaseUrl });
        var guestTab = await phone.NewPageAsync();
        var guest = new GuestPage(guestTab);
        await guest.GotoAsync(code);
        await guest.IsFollowingAsync();

        var slide = new CodeSlide(guest.Slide);
        await Expect(slide.Window).ToBeVisibleAsync();
        await Expect(slide.Window).ToHaveAttributeAsync("data-drawing", "done");
        var seen = await slide.Lines.First.EvaluateAsync<double>("e => e.getBoundingClientRect().height");
        var viewport = guestTab.ViewportSize!;
        var window = (await slide.Window.BoundingBoxAsync()).ShouldNotBeNull();
        await guestTab.ScreenshotAsync(new() { Path = Path.Combine(Scratch(), "w3a-phone-code.png") });
        await TestContext.Progress.WriteLineAsync(
            $"PHONE LOOK: viewport {viewport.Width}x{viewport.Height}, window {window.Width:F0}x{window.Height:F0} CSS px, one code line {seen:F1} CSS px tall (the type is about {seen / 1.6:F1} px)");
        window.Width.ShouldBeLessThanOrEqualTo(viewport.Width);
    }

    [Test]
    public async Task Pictures_WhenTheTemplateBringsItsOwnFont_ShouldDrawAChartAndADiagramInThatFont()
    {
        var dir = NewFolder("own-font");
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        await SignIn.AsAsync(Page, TestUser.Sam);

        // A template with a wide font for its heads and body, whose rights a person ticks, then a deck on it.
        var created = await AgentSeed.CallAsync(agent, "create_template", new() { ["name"] = $"Harbour Sans {Guid.NewGuid():N}"[..28], ["from"] = "talk" });
        var template = created.GetProperty("template").GetString()!;
        var upload = await AgentSeed.CallAsync(agent, "upload_asset", new() { ["template"] = template, ["kind"] = "font", ["filename"] = "wide.woff2" });
        string assetId;
        using (var http = new HttpClient())
        using (var content = new ByteArrayContent(FontFixtures.Wide()))
        {
            content.Headers.ContentType = new MediaTypeHeaderValue("font/woff2");
            using var put = await http.PutAsync(upload.GetProperty("upload_url").GetString()!, content);
            var body = await put.Content.ReadAsStringAsync();
            ((int)put.StatusCode).ShouldBe(200, body);
            assetId = JsonDocument.Parse(body).RootElement.GetProperty("assetId").GetString()!;
        }
        var type = JsonSerializer.Deserialize<Dictionary<string, object?>>(
            (await AgentSeed.CallAsync(agent, "get_template", new() { ["template"] = template })).GetProperty("manifest").GetProperty("type").GetRawText())!;
        type["head"] = FAMILY;
        type["body"] = FAMILY;
        await AgentSeed.CallAsync(agent, "update_template", new()
        {
            ["template"] = template,
            ["manifest"] = new
            {
                fonts = new[]
                {
                    new { role = "head", family = FAMILY, file = assetId, weight = 900, style = "normal" },
                    new { role = "body", family = FAMILY, file = assetId, weight = 900, style = "normal" },
                },
                type,
            },
        });
        var tick = await Page.APIRequest.PostAsync($"/api/templates/{template}/assets/font-rights", new() { Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl } });
        tick.Status.ShouldBe(200, await tick.TextAsync());
        await AgentSeed.CallAsync(agent, "publish_template", new() { ["template"] = template });
        var deck = (await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Harbour in its own font {Guid.NewGuid():N}", ["template"] = template })).GetProperty("deck").GetString()!;

        string? script = null;
        var samples = new Dictionary<string, JsonNode>();
        foreach (var kind in new[] { "heatmap", "architecture" })
        {
            var guide = await AgentSeed.CallAsync(agent, "image_guide", new() { ["kind"] = kind, ["deck"] = deck });
            script ??= guide.GetProperty("script").GetString()!;
            samples[kind] = SampleOf(guide.GetProperty("guide").GetString()!, kind);
            await File.WriteAllTextAsync(Path.Combine(dir, $"{kind}.json"), samples[kind].ToJsonString());
        }

        var run = await RunScriptAsync(dir, script!, ["heatmap.json", "architecture.json"]);

        // Each is drawn, or refused with words that say what to change; here the samples fit, so both are drawn.
        run.Failed.ShouldBeEmpty($"{run.Out}\nA refusal must tell the agent what to change.");
        run.Exit.ShouldBe(0, run.Err);
        run.Drawn.Count.ShouldBe(2);
        File.Copy(Path.Combine(dir, "heatmap.png"), Path.Combine(Scratch(), "w3a-font-heatmap.png"), true);
        File.Copy(Path.Combine(dir, "architecture.png"), Path.Combine(Scratch(), "w3a-font-architecture.png"), true);

        // The font the browser really used, not only the CSS: the picture page draws the same file as draw.mjs does, and
        // Chrome says which platform font set each text.
        var picture = JsonNode.Parse(Regex.Match(script!, @"const PICTURE = (\{.*\});").Groups[1].Value)!;
        foreach (var kind in samples.Keys)
        {
            var body = (JsonObject)samples[kind].DeepClone();
            body["look"] = picture["look"]!.DeepClone();
            var tab = await Page.Context.NewPageAsync();
            try
            {
                await tab.GotoAsync(picture["url"]!.GetValue<string>());
                var page = new PicturePage(tab);
                await page.ChooseFileAsync($"{kind}.json", body.ToJsonString());
                await Expect(page.Root).ToHaveAttributeAsync("data-settled", "true");
                await Expect(page.Root).Not.ToHaveAttributeAsync("data-error", new Regex(".*"));
                var families = await page.Picture.EvaluateAsync<string[]>(
                    """
                    root => [...root.querySelectorAll('text, span, p, div')]
                        .filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
                        .map(e => getComputedStyle(e).fontFamily)
                    """);
                families.ShouldNotBeEmpty();
                families.ShouldAllBe(f => f.Contains(FAMILY), $"{kind}: a text is not set in {FAMILY}: {string.Join(" | ", families.Distinct())}");
                (await tab.EvaluateAsync<bool>(
                    "family => [...document.fonts].some(f => f.family.replace(/[\"']/g, '') === family && f.status === 'loaded') && document.fonts.check(`16px \"${family}\"`)",
                    FAMILY)).ShouldBeTrue($"{kind}: {FAMILY} did not load");
                var used = await PlatformFontsAsync(tab);
                used.ShouldNotBeEmpty();
                used.ShouldContain(font => font.Custom && font.Glyphs > 0, $"{kind}: Chrome drew no text in a custom font: {string.Join(", ", used)}");
                used.ShouldAllBe(font => font.Custom, $"{kind}: some text was drawn in a font that is not the template's: {string.Join(", ", used)}");
            }
            finally
            {
                await tab.CloseAsync();
            }
        }
    }

    // The platform fonts Chrome used for every text of the picture: its name, whether it is a font the page brought, and
    // how many glyphs it drew.
    private static async Task<List<(string Name, bool Custom, int Glyphs)>> PlatformFontsAsync(IPage tab)
    {
        var cdp = await tab.Context.NewCDPSessionAsync(tab);
        await cdp.SendAsync("DOM.enable");
        await cdp.SendAsync("CSS.enable");
        var root = (await cdp.SendAsync("DOM.getDocument", new() { ["depth"] = 0 }))!.Value.GetProperty("root").GetProperty("nodeId").GetInt32();
        var found = (await cdp.SendAsync("DOM.querySelectorAll", new() { ["nodeId"] = root, ["selector"] = "[data-testid=\"picture\"] *" }))!.Value.GetProperty("nodeIds");
        var fonts = new List<(string, bool, int)>();
        foreach (var node in found.EnumerateArray())
        {
            var result = (await cdp.SendAsync("CSS.getPlatformFontsForNode", new() { ["nodeId"] = node.GetInt32() }))!.Value;
            foreach (var font in result.GetProperty("fonts").EnumerateArray())
            {
                fonts.Add((font.GetProperty("familyName").GetString()!, font.GetProperty("isCustomFont").GetBoolean(), font.GetProperty("glyphCount").GetInt32()));
            }
        }
        return fonts.Where(f => f.Item3 > 0).ToList();
    }

    private static void Shows(CodeSlide.CodeState state, int[] lit, int dim)
    {
        state.Lit.ShouldBe(lit);
        state.Dim.ShouldBe(dim);
    }

    private static string TextOf(CallToolResult result) => string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));

    // Where the pictures, PDFs and screenshots of a run are kept for whoever looks at them afterwards.
    private static string Scratch()
    {
        var root = Environment.GetEnvironmentVariable("AGENT_SCRATCH_ROOT") ?? Path.GetTempPath();
        var path = Path.Combine(root, "SW-1661", "w3a");
        Directory.CreateDirectory(path);
        return path;
    }

    private static string NewFolder(string name)
    {
        var path = Path.Combine(Scratch(), $"{name}-{Guid.NewGuid():N}"[..40]);
        Directory.CreateDirectory(path);
        return path;
    }

    // The first ```json block of a kind's guide, as the agent takes it.
    private static JsonNode SampleOf(string guide, string kind)
    {
        var match = SampleBlock().Match(guide);
        match.Success.ShouldBeTrue($"the {kind} guide has no json sample");
        var sample = JsonNode.Parse(match.Groups["json"].Value)!;
        sample["kind"]!.GetValue<string>().ShouldBe(kind);
        return sample;
    }

    [GeneratedRegex(@"```json\s*(?<json>\{.*?\n?\})\s*```", RegexOptions.Singleline)]
    private static partial Regex SampleBlock();

    // contracts/picture-sizes.json, found from the test binaries.
    private static Dictionary<string, (int Width, int Height)> SlotSizes()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory != null; directory = directory.Parent)
        {
            var file = Path.Combine(directory.FullName, "contracts", "picture-sizes.json");
            if (File.Exists(file))
            {
                return JsonNode.Parse(File.ReadAllText(file))!.AsObject()
                    .ToDictionary(p => p.Key, p => (p.Value!["width"]!.GetValue<int>(), p.Value["height"]!.GetValue<int>()));
            }
        }
        throw new InvalidOperationException("No contracts/picture-sizes.json above the test binaries.");
    }

    // The screenshots a sample names (browser, phones) made up in a real browser, saved beside the files.
    private async Task WriteScreenshotsAsync(string dir, JsonNode sample)
    {
        var names = new List<string>();
        void Walk(JsonNode? node)
        {
            switch (node)
            {
                case JsonObject o:
                    foreach (var (key, value) in o)
                    {
                        if (key == "image" && value is JsonValue v) names.Add(v.GetValue<string>());
                        else Walk(value);
                    }
                    break;
                case JsonArray a:
                    a.ToList().ForEach(Walk);
                    break;
            }
        }
        Walk(sample["data"]);
        var phone = sample["kind"]!.GetValue<string>() == "phones";
        await using var context = await Browser.NewContextAsync(new() { ViewportSize = phone ? new() { Width = 390, Height = 844 } : new() { Width = 1280, Height = 800 } });
        foreach (var name in names)
        {
            var tab = await context.NewPageAsync();
            await tab.SetContentAsync(phone
                ? "<body style='margin:0;font-family:sans-serif;background:#f4f1ea'><h2 style='margin:24px'>Harbour booking</h2>"
                    + string.Concat(Enumerable.Range(1, 6).Select(n => $"<div style='margin:12px 24px;padding:16px;background:#fff;border-radius:8px'>Guest detail {n}</div>"))
                    + "<button style='margin:24px;padding:20px 48px;font-size:22px;background:#0b6b5c;color:#fff;border:0;border-radius:8px'>Pay</button></body>"
                : "<body style='margin:0;font-family:sans-serif;background:#f4f1ea'><div style='padding:24px;background:#0b6b5c;color:#fff;font-size:28px'>Harbour stays</div>"
                    + "<div style='margin:24px;padding:16px;background:#fff;border-radius:8px;font-size:20px'>Where to? Nights? Guests?</div>"
                    + "<div style='display:flex;gap:24px;margin:24px'>"
                    + string.Concat(Enumerable.Range(1, 3).Select(n => $"<div style='flex:1;height:360px;background:#fff;border-radius:12px;padding:16px;font-size:20px'>Harbour loft {n}<br>EUR {120 + n * 8} a night</div>"))
                    + "</div></body>");
            await File.WriteAllBytesAsync(Path.Combine(dir, name), await tab.ScreenshotAsync());
            await tab.CloseAsync();
        }
    }

    private sealed record Run(int Exit, string Out, string Err, List<JsonElement> Drawn, List<JsonElement> Failed);

    // The agent saves the script word for word as draw.mjs, in a folder where playwright can be found (a link to the
    // client's own node_modules), and runs it once for the files, from that folder.
    private static async Task<Run> RunScriptAsync(string dir, string script, string[] files)
    {
        await File.WriteAllTextAsync(Path.Combine(dir, "draw.mjs"), script);
        var modules = Path.Combine(dir, "node_modules");
        if (!Directory.Exists(modules)) Directory.CreateSymbolicLink(modules, ClientModules());
        var info = new ProcessStartInfo("node") { WorkingDirectory = dir, RedirectStandardOutput = true, RedirectStandardError = true };
        info.ArgumentList.Add("draw.mjs");
        files.ToList().ForEach(info.ArgumentList.Add);
        using var process = Process.Start(info)!;
        var stdout = process.StandardOutput.ReadToEndAsync();
        var stderr = process.StandardError.ReadToEndAsync();
        using var limit = new CancellationTokenSource(TimeSpan.FromMinutes(6));
        await process.WaitForExitAsync(limit.Token);
        var output = await stdout;
        var result = JsonDocument.Parse(output).RootElement;
        return new Run(
            process.ExitCode,
            output,
            await stderr,
            [.. result.GetProperty("drawn").EnumerateArray()],
            [.. result.GetProperty("failed").EnumerateArray()]);
    }

    private static string ClientModules()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory != null; directory = directory.Parent)
        {
            var modules = Path.Combine(directory.FullName, "SlideWorks.Client", "node_modules");
            if (Directory.Exists(Path.Combine(modules, "playwright"))) return modules;
        }
        throw new InvalidOperationException("The client's node_modules (with playwright) is not above the test binaries: run tools/agent/bootstrap.");
    }

    private sealed record Shot(byte[] Png, int ImageWidth);

    // preview_deck's own steps for slide 1, in a fresh anonymous browser: its render URL, waiting for its wait_for, and
    // the screenshot; and how wide the picture on the slide really is.
    private async Task<Shot> PreviewOfSlideOneAsync(JsonElement preview)
    {
        var viewport = preview.GetProperty("viewport");
        await using var context = await Browser.NewContextAsync(new()
        {
            ViewportSize = new() { Width = viewport.GetProperty("width").GetInt32(), Height = viewport.GetProperty("height").GetInt32() },
        });
        var tab = await context.NewPageAsync();
        await tab.GotoAsync(preview.GetProperty("render_url").GetString()!.Replace("{slide}", "1"));
        await tab.WaitForSelectorAsync(preview.GetProperty("wait_for").GetString()!);
        (await tab.GetByTestId("render-slide").GetAttributeAsync("data-error")).ShouldBeNull();
        var width = await tab.GetByTestId("image-picture").EvaluateAsync<int>("img => img.naturalWidth");
        return new Shot(await tab.ScreenshotAsync(), width);
    }
}
