using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Playwright;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Features.Templates.Layouts;

namespace SlideWorks.WebApi.Infrastructure.Rendering;

// The server's own preview.mjs and draw.mjs (SW-1720 C5): an unsaved slide on /render/draft, a picture on /render/picture, a custom layout on /render/layout,
// in the shared headless Chromium, with a Draft token issued for each drawing. It takes no slot of PlaywrightRenderEngine.
// Every drawing has a fresh context that reaches only the app's own origin (and the page's blob: and data: addresses) and
// RenderOptions.Timeout to finish. A page that says data-error is a RenderingFailedException with the page's words; any
// other Playwright failure is "page error", because Playwright's messages hold the address with the token.
public sealed class PlaywrightDraftEngine(RenderBrowser browser, IRenderTokens tokens, IConfiguration configuration, IServer server) : IDraftEngine
{
    private const int PICTURE_SCALE = 2;
    private const string PAGE_ERROR = "page error";
    // The longest file name the usual file systems take, in UTF-8 bytes.
    private const int FILE_NAME_MAX_BYTES = 255;
    private const string JSON_TYPE = "application/json";
    private const string DRAFT_PAGE = "draft-page";
    private const string PICTURE_PAGE = "picture-page";
    private const string LAYOUT_PAGE = "layout-render-page";
    private const string SETTLED = "[data-settled=\"true\"]";

    private readonly RenderOptions _options = RenderOptions.From(configuration);

    public Task<RenderedSlide> DrawSlideAsync(DraftSlideDrawing drawing, CancellationToken ct) =>
        InTimeAsync(deadline => WithFilesAsync(drawing.Files, paths => InContextAsync(1, context => SlideAsync(context, drawing, paths), deadline), deadline), ct);

    public Task<RenderedPicture> DrawPictureAsync(PictureDrawing drawing, CancellationToken ct) =>
        InTimeAsync(deadline => WithFilesAsync(drawing.Files, paths => InContextAsync(PICTURE_SCALE, context => PictureAsync(context, drawing, paths), deadline), deadline), ct);

    public Task<RenderedLayout> DrawLayoutAsync(LayoutDrawing drawing, CancellationToken ct) =>
        InTimeAsync(deadline => InContextAsync(1, context => LayoutAsync(context, drawing), deadline), ct);

    // The deadline covers the files, the browser start and the page. An abandoned drawing has its context closed, so it
    // ends and deletes its folder.
    private async Task<T> InTimeAsync<T>(Func<CancellationToken, Task<T>> draw, CancellationToken ct)
    {
        var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(_options.Timeout);
        var deadlineToken = deadline.Token;
        var drawing = draw(deadlineToken);
        _ = drawing.ContinueWith(_ => deadline.Dispose(), CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default);
        var stopped = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using (deadlineToken.Register(() => stopped.TrySetResult()))
        {
            // A drawing cancelled by the deadline can finish before the deadline's own signal; it is still a timeout.
            if (await Task.WhenAny(drawing, stopped.Task) == drawing && !(drawing.IsCanceled && deadlineToken.IsCancellationRequested))
            {
                return await drawing;
            }
        }

        ct.ThrowIfCancellationRequested();
        throw new System.TimeoutException(PlaywrightRenderEngine.TIMED_OUT);
    }

    // Playwright takes no more than 50 MB of files from memory, so the page gets them from a folder of this drawing's own.
    private static async Task<T> WithFilesAsync<T>(IReadOnlyList<DrawFile> files, Func<IReadOnlyList<string>, Task<T>> draw, CancellationToken ct)
    {
        var folder = Directory.CreateTempSubdirectory("slideworks-draft-").FullName;
        try
        {
            var paths = new List<string>();
            foreach (var file in files)
            {
                var path = Path.Combine(folder, FileName(file.Name));
                await CopyAsync(file, path, ct);
                paths.Add(path);
            }

            return await draw(paths);
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    // The system's words for a failed write hold the path, and so the client's name: none of them are passed on.
    private static async Task CopyAsync(DrawFile file, string path, CancellationToken ct)
    {
        try
        {
            await using var source = await file.OpenAsync(ct);
            await using var target = File.Create(path);
            await source.CopyToAsync(target, ct);
        }
        catch (IOException)
        {
            throw new RenderingFailedException("a file could not be written for the drawing");
        }
    }

    private static string FileName(string name)
    {
        if (name is "" or "." or ".." || name.AsSpan().IndexOfAny('/', '\\', '\0') >= 0)
        {
            throw new RenderingFailedException("name: must be a file name with no folder");
        }

        return Encoding.UTF8.GetByteCount(name) > FILE_NAME_MAX_BYTES
            ? throw new RenderingFailedException($"name: at most {FILE_NAME_MAX_BYTES} bytes")
            : name;
    }

    // A fresh context for one drawing, and one more try in a new browser when the browser dies under it.
    private async Task<T> InContextAsync<T>(int scale, Func<IBrowserContext, Task<T>> draw, CancellationToken ct)
    {
        var chromium = await browser.GetAsync(ct);
        try
        {
            try
            {
                return await InNewContextAsync(chromium, scale, draw, ct);
            }
            catch (PlaywrightException) when (!chromium.IsConnected && !ct.IsCancellationRequested)
            {
                return await InNewContextAsync(await browser.GetAsync(ct), scale, draw, ct);
            }
        }
        catch (PlaywrightException)
        {
            ct.ThrowIfCancellationRequested();
            throw new RenderingFailedException(PAGE_ERROR);
        }
    }

    private async Task<T> InNewContextAsync<T>(IBrowser chromium, int scale, Func<IBrowserContext, Task<T>> draw, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        var origin = BaseUrl();
        await using var context = await chromium.NewContextAsync(new BrowserNewContextOptions
        {
            BaseURL = origin.ToString(),
            ViewportSize = new ViewportSize { Width = PlaywrightRenderEngine.SLIDE_WIDTH, Height = PlaywrightRenderEngine.SLIDE_HEIGHT },
            DeviceScaleFactor = scale,
            ServiceWorkers = ServiceWorkerPolicy.Block,
        });
        await using var closeOnDeadline = ct.Register(() => _ = context.CloseAsync());
        // No timeouts of Playwright's own: the deadline closes the context, and a timeout's message would hold the token.
        context.SetDefaultTimeout(0);
        await context.RouteAsync("**/*", route => Allowed(route.Request.Url, origin) ? route.ContinueAsync() : route.AbortAsync());
        return await draw(context);
    }

    private async Task<RenderedSlide> SlideAsync(IBrowserContext context, DraftSlideDrawing drawing, IReadOnlyList<string> paths)
    {
        var page = await context.NewPageAsync();
        await page.GotoAsync(PageAddress("render/draft", drawing.TemplateRef, drawing.TemplateVersion));
        await page.GetByTestId("draft-images").SetInputFilesAsync(paths);
        // SlidesJson goes in as it was sent, so the page reads what the person wrote.
        var written = $$"""{"title":{{JsonSerializer.Serialize(drawing.Title)}},"slides":{{drawing.SlidesJson}},"only":{{drawing.Number}},"images":{{JsonSerializer.Serialize(drawing.ImageNames)}}}""";
        await page.GetByTestId("draft-slides").SetInputFilesAsync(JsonFile("slides.json", written));
        await page.WaitForSelectorAsync($"[data-testid={DRAFT_PAGE}]{SETTLED}");
        await ThrowOnErrorAsync(page.GetByTestId(DRAFT_PAGE));

        // With `only` the page mounts that one slide.
        var slide = page.GetByTestId("draft-slide");
        if (await slide.CountAsync() == 0)
        {
            throw new RenderingFailedException($"no slide {drawing.Number}");
        }

        await ThrowOnErrorAsync(slide);
        var png = await slide.ScreenshotAsync(new LocatorScreenshotOptions { Type = ScreenshotType.Png });
        return new RenderedSlide(png, PlaywrightRenderEngine.ParseChecks(await slide.GetAttributeAsync("data-checks")));
    }

    private async Task<RenderedPicture> PictureAsync(IBrowserContext context, PictureDrawing drawing, IReadOnlyList<string> paths)
    {
        var page = await context.NewPageAsync();
        await page.GotoAsync(PageAddress("render/picture", drawing.TemplateRef, drawing.TemplateVersion));
        await page.GetByTestId("picture-images").SetInputFilesAsync(paths);
        await page.GetByTestId("picture-file").SetInputFilesAsync(JsonFile("picture.json", WithLook(drawing.PictureJson, drawing.LookJson)));
        await page.WaitForSelectorAsync($"[data-testid={PICTURE_PAGE}]{SETTLED}");
        await ThrowOnErrorAsync(page.GetByTestId(PICTURE_PAGE));

        var picture = page.GetByTestId("picture");
        var box = await picture.BoundingBoxAsync() ?? throw new RenderingFailedException("The page drew no picture");
        var png = await picture.ScreenshotAsync(new LocatorScreenshotOptions { Type = ScreenshotType.Png });
        return new RenderedPicture(png, (int)Math.Round(box.Width * PICTURE_SCALE), (int)Math.Round(box.Height * PICTURE_SCALE));
    }

    // The picture is the maximum render's: the one the safe-area check measures.
    private async Task<RenderedLayout> LayoutAsync(IBrowserContext context, LayoutDrawing drawing)
    {
        var page = await context.NewPageAsync();
        await page.GotoAsync(PageAddress("render/layout", drawing.TemplateId, TemplateVersion.DRAFT));
        await page.GetByTestId("layout-file").SetInputFilesAsync(JsonFile("layout.json", drawing.SubjectJson));
        await page.WaitForSelectorAsync($"[data-testid={LAYOUT_PAGE}]{SETTLED}");
        var root = page.GetByTestId(LAYOUT_PAGE);
        await ThrowOnErrorAsync(root);

        var measured = await root.GetAttributeAsync("data-result") ?? throw new RenderingFailedException("The page measured nothing");
        var png = await page.GetByTestId("layout-render-maximum").ScreenshotAsync(new LocatorScreenshotOptions { Type = ScreenshotType.Png });
        return new RenderedLayout(png, JsonSerializer.Deserialize<LayoutMeasurement>(measured, JsonSerializerOptions.Web)!);
    }

    // The page's words, without the "Rendering failed: " they may already start with.
    private static async Task ThrowOnErrorAsync(ILocator element)
    {
        var error = await element.GetAttributeAsync("data-error");
        if (error != null)
        {
            throw new RenderingFailedException(error.StartsWith(PlaywrightRenderEngine.FAILED, StringComparison.Ordinal) ? error[PlaywrightRenderEngine.FAILED.Length..] : error);
        }
    }

    // The picture's object with the look added as its last field, so it wins over one already there. Anything that isn't an
    // object goes to the page as it is, which says so in its own words.
    private static string WithLook(string pictureJson, string lookJson)
    {
        var text = pictureJson.TrimStart('\uFEFF').Trim();
        try
        {
            using var document = JsonDocument.Parse(text);
            if (document.RootElement.ValueKind != JsonValueKind.Object)
            {
                return text;
            }

            var comma = document.RootElement.EnumerateObject().Any() ? "," : "";
            return $"{text[..^1]}{comma}\"look\":{lookJson}}}";
        }
        catch (JsonException)
        {
            return text;
        }
    }

    private static FilePayload JsonFile(string name, string json) =>
        new() { Name = name, MimeType = JSON_TYPE, Buffer = Encoding.UTF8.GetBytes(json) };

    private string PageAddress(string path, string? templateRef, int? templateVersion)
    {
        var version = templateVersion ?? 0;
        var token = tokens.Issue(DraftSubject.Of(templateRef ?? "", version), RenderPurpose.Draft);
        return $"/{path}#token={Uri.EscapeDataString(token)}&template={Uri.EscapeDataString(templateRef ?? "")}&version={version}";
    }

    private static bool Allowed(string url, Uri origin) =>
        url.StartsWith("blob:", StringComparison.Ordinal)
        || url.StartsWith("data:", StringComparison.Ordinal)
        || (Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && Uri.Compare(uri, origin, UriComponents.SchemeAndServer, UriFormat.Unescaped, StringComparison.OrdinalIgnoreCase) == 0);

    // As PlaywrightRenderEngine finds the app: SLIDEWORKS_RENDER_URL, else the address Kestrel listens on, a wildcard host
    // turned into IPv4 loopback.
    private Uri BaseUrl()
    {
        if (_options.BaseUrl != null)
        {
            return new Uri(_options.BaseUrl.GetLeftPart(UriPartial.Authority));
        }

        var addresses = server.Features.Get<IServerAddressesFeature>()?.Addresses ?? [];
        var address = addresses.FirstOrDefault(a => a.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) ?? addresses.FirstOrDefault()
            ?? throw new RendererUnavailableException($"The app has no address for the draft pages; set {RenderOptions.URL_SETTING}");
        var loopback = address
            .Replace("://+", "://127.0.0.1", StringComparison.Ordinal)
            .Replace("://*", "://127.0.0.1", StringComparison.Ordinal)
            .Replace("://0.0.0.0", "://127.0.0.1", StringComparison.Ordinal)
            .Replace("://[::]", "://127.0.0.1", StringComparison.Ordinal);
        return new Uri(new Uri(loopback).GetLeftPart(UriPartial.Authority));
    }
}
