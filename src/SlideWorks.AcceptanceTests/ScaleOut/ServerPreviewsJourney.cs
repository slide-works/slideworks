using System.Diagnostics;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// What the server preview journeys share: two pods of the real app with server previews on (TwoPodApp), each drawing in its
// own headless Chromium from the one queue. An agent talks to a pod over MCP and never opens a browser of its own. Which pod
// draws a row is the queue's business, so a journey says nothing about it unless it has stopped the other one.
public abstract class ServerPreviewsJourney : AcceptanceTest
{
    // A drawing is a page load in a browser that may be starting up, on a machine that is running other things.
    protected const float DRAW_TIMEOUT = 60_000;

    private TwoPodApp _pods = null!;

    protected TwoPodApp Pods => _pods;

    // Test services a journey adds to pod B.
    protected virtual Action<IServiceCollection>? ServicesOfB => null;

    public override BrowserNewContextOptions ContextOptions() => new()
    {
        BaseURL = _pods.A.BaseUrl,
        ViewportSize = new ViewportSize { Width = 1280, Height = 800 },
    };

    [OneTimeSetUp]
    public async Task StartPods() => _pods = await TwoPodApp.StartAsync(serverPreviews: true, ServicesOfB);

    [OneTimeTearDown]
    public async Task StopPods()
    {
        if (_pods != null)
        {
            await _pods.DisposeAsync();
        }
    }

    // A browser signed in as the person on the pod. The caller disposes it.
    protected async Task<IBrowserContext> OpenAsAsync(TwoPodApp.Pod pod, TestUser person)
    {
        var context = await Browser.NewContextAsync(new BrowserNewContextOptions
        {
            BaseURL = pod.BaseUrl,
            ViewportSize = new ViewportSize { Width = 1280, Height = 800 },
        });
        await context.AddCookiesAsync(
        [
            new Microsoft.Playwright.Cookie { Name = TestAuthScheme.COOKIE, Value = person.Email, Url = pod.BaseUrl },
        ]);
        return context;
    }

    // Plain requests to the pod as the person, with no browser. The caller disposes it.
    protected static HttpClient HttpAs(TwoPodApp.Pod pod, TestUser person)
    {
        var http = new HttpClient { BaseAddress = new Uri(pod.BaseUrl) };
        http.DefaultRequestHeaders.Add(TestAuthScheme.HEADER, person.Email);
        return http;
    }

    // An address one pod handed out, asked of another.
    protected static string On(TwoPodApp.Pod pod, string url) => pod.BaseUrl + new Uri(url).PathAndQuery;

    // A tool's answer with pictures: its JSON and each attached PNG, in order. Fails the test on a tool error.
    protected static async Task<(JsonElement Json, List<byte[]> Pictures)> CallForPicturesAsync(
        McpClient agent, string tool, Dictionary<string, object?> arguments)
    {
        var result = await agent.CallToolAsync(tool, arguments);
        var text = result.Content.OfType<TextContentBlock>().Single().Text;
        (result.IsError ?? false).ShouldBeFalse($"{tool} failed: {text}");
        var pictures = result.Content.OfType<ImageContentBlock>().Select(image => image.DecodedData.ToArray()).ToList();
        return (JsonSerializer.Deserialize<JsonElement>(text), pictures);
    }

    // try_page without slides: its text is the brief in Markdown, and the fields are the structured content. Returns the
    // address it gives for image files.
    protected static async Task<string> StepsUploadUrlAsync(McpClient agent, string text)
    {
        var result = await agent.CallToolAsync("try_page", new Dictionary<string, object?> { ["text"] = text });
        var brief = result.Content.OfType<TextContentBlock>().Single().Text;
        (result.IsError ?? false).ShouldBeFalse($"try_page failed: {brief}");
        return result.StructuredContent.ShouldNotBeNull().GetProperty("upload_url").GetString().ShouldNotBeNull();
    }

    // A PNG of one colour, made by the test's browser.
    protected async Task<byte[]> SolidPngAsync(string colour, int width, int height) => Convert.FromBase64String(await Page.EvaluateAsync<string>(
        """
        ([colour, width, height]) => {
          const canvas = Object.assign(document.createElement('canvas'), { width, height });
          const context = canvas.getContext('2d');
          context.fillStyle = colour;
          context.fillRect(0, 0, width, height);
          return canvas.toDataURL('image/png').split(',')[1];
        }
        """,
        new object[] { colour, width, height }));

    // The red, green and blue of the pixel in the middle of a PNG.
    protected Task<int[]> MiddleColourAsync(byte[] png) => Page.EvaluateAsync<int[]>(
        """
        async png => {
          const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
          await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          return Array.from(context.getImageData(image.width >> 1, image.height >> 1, 1, 1).data.slice(0, 3));
        }
        """,
        Convert.ToBase64String(png));

    // Whether a PNG holds more than one colour, so it isn't an empty surface.
    protected Task<bool> HasMoreThanOneColourAsync(byte[] png) => Page.EvaluateAsync<bool>(
        """
        async png => {
          const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
          await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          const pixels = new Uint32Array(context.getImageData(0, 0, image.width, image.height).data.buffer);
          return pixels.some(pixel => pixel !== pixels[0]);
        }
        """,
        Convert.ToBase64String(png));

    protected static int[] Numbers(JsonElement json, string property)
        => [.. json.GetProperty(property).EnumerateArray().Select(number => number.GetInt32())];

    // The preview's data, read until it says what is waited for.
    protected static async Task<JsonElement> PreviewWhenAsync(HttpClient http, string previewId, Func<JsonElement, bool> reached)
    {
        var waited = Stopwatch.StartNew();
        while (true)
        {
            var body = await http.GetStringAsync($"/api/previews/{previewId}");
            var view = JsonSerializer.Deserialize<JsonElement>(body);
            if (reached(view))
            {
                return view;
            }
            waited.Elapsed.ShouldBeLessThan(TimeSpan.FromMilliseconds(DRAW_TIMEOUT), $"the preview stayed at {body}");
            await Task.Delay(20);
        }
    }

    protected static int Drawn(JsonElement preview)
        => preview.GetProperty("slides").EnumerateArray().Count(slide => slide.GetProperty("state").GetString() == "drawn");

    // The id in the upload address try_page hands out: {base}/api/previews/{id}/files/{token}.
    protected static string PreviewIdOf(string uploadUrl) => new Uri(uploadUrl).Segments[3].TrimEnd('/');

    protected static object Quote(string quote) => new { layout = "quote", slots = new { quote, attribution = "Sam Rivera" } };
}
