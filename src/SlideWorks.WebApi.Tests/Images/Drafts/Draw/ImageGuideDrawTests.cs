using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Images.Drafts.Draw;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.ServerPreviews;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Draw;

// image_guide with server previews on, over the wire, with fake previews and a fake drawing.
[TestFixture]
[CancelAfter(60000)]
public partial class ImageGuideDrawTests : PreviewsOnFixture
{
    private const string SERVER_FILES = "Where this guide says a file beside the JSON file, send the image to the upload address and use its name.";

    private static readonly JsonSerializerOptions UNESCAPED = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private readonly FakeServerDraws _draws = new();
    private readonly CommandHook _hook = new();
    private readonly DeleteHook _deletes = new();
    private FakePreviews _previews = new();
    private McpTestClient _agent = null!;
    private int _before;

    protected override Action<IServiceCollection>? ConfigureTestServices
    {
        get
        {
            var queue = base.ConfigureTestServices;
            return services =>
            {
                queue!(services);
                services.AddSingleton<IServerDraws>(_draws);
                services.AddScoped<IPreviews>(_ => _previews);
                services.ConfigureAppDbContext(options => options.AddInterceptors(_hook));
                var real = services.Last(d => d.ServiceType == typeof(IBlobStore));
                services.Remove(real);
                services.AddSingleton<IBlobStore>(provider => new HookedBlobStore((IBlobStore)real.ImplementationFactory!(provider), _deletes));
            };
        }
    }

    // This test's picture drawings.
    private IReadOnlyList<PictureWork> Drawn => [.. _draws.Pictures.Skip(_before)];

    [OneTimeSetUp]
    public async Task ConnectAgent() => _agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");

    [OneTimeTearDown]
    public async Task DisconnectAgent() => await _agent.DisposeAsync();

    [SetUp]
    public void StartClean()
    {
        _previews = new FakePreviews();
        _draws.Failure = null;
        _hook.Before = null;
        _hook.Break = false;
        _deletes.Before = null;
        _deletes.AfterPut = null;
        _before = _draws.Pictures.Count;
    }

    [Test]
    public async Task Call_WhenNoPicture_ShouldGiveTheGuideWithoutAScript()
    {
        var general = await CallAsync("{}");

        var structured = general.GetProperty("structuredContent");
        structured.EnumerateObject().Select(p => p.Name).ShouldBe(["guide"]);
        structured.GetProperty("guide").GetString().ShouldBe(GuideText.On);
        _previews.Calls.ShouldBeEmpty();

        foreach (var kind in PictureKinds.Names)
        {
            var result = await CallAsync(Json(new { kind }));

            var answer = result.GetProperty("structuredContent");
            answer.EnumerateObject().Select(p => p.Name).ShouldBe(["guide", "upload_url", "expires_in_seconds"]);
            answer.GetProperty("guide").GetString()!.ShouldStartWith($"{SERVER_FILES}\n\n# ");
            answer.GetProperty("upload_url").GetString().ShouldBe(FakePreviews.UPLOAD_URL);
            answer.GetProperty("expires_in_seconds").GetInt32().ShouldBe(3600);
        }
        _previews.Calls.Distinct().ShouldBe(["open:pictures"]);
        Drawn.ShouldBeEmpty();
    }

    [Test]
    public async Task Call_WhenPictureGiven_ShouldReturnAnIdAndThePicture()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);

        // The kind comes from the argument alone.
        var result = await CallAsync("""{"kind":"line","deck":"DECK","picture":{"slot":"image","data":{"unit":"ครั้ง"}}}""".Replace("DECK", deck, StringComparison.Ordinal));

        IsError(result).ShouldBeFalse(result.GetRawText());
        var structured = result.GetProperty("structuredContent");
        structured.EnumerateObject().Select(p => p.Name).ShouldBe(["id", "width", "height", "expires_in_seconds"]);
        var id = structured.GetProperty("id").GetString()!;
        DraftId().IsMatch(id).ShouldBeTrue(id);
        structured.GetProperty("width").GetInt32().ShouldBe(FakeRenderEngine.WIDTH);
        structured.GetProperty("height").GetInt32().ShouldBe(FakeRenderEngine.HEIGHT);
        structured.GetProperty("expires_in_seconds").GetInt32().ShouldBe(86_400);
        var image = result.GetProperty("content").EnumerateArray().Single(b => b.GetProperty("type").GetString() == "image");
        image.GetProperty("mimeType").GetString().ShouldBe("image/png");
        image.GetProperty("data").GetBytesFromBase64().ShouldBe(FakeRenderEngine.PNG.ToArray());

        var work = Drawn.ShouldHaveSingleItem();
        work.OwnerId.ShouldBe(_agent.PresenterId);
        work.TemplateRef.ShouldNotBeNullOrEmpty();
        work.FileNames.ShouldBeEmpty();
        work.PictureJson.ShouldContain("ครั้ง");
        using var sent = JsonDocument.Parse(work.PictureJson);
        sent.RootElement.GetProperty("kind").GetString().ShouldBe("line");
        using var look = JsonDocument.Parse(work.LookJson);
        look.RootElement.ValueKind.ShouldBe(JsonValueKind.Object);
        look.RootElement.EnumerateObject().ShouldNotBeEmpty();
        _draws.Waits[^1].ShouldNotBeNull().ShouldBeInRange(TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(50));

        using var scope = Factory.Services.CreateScope();
        var draft = await scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>().PictureDrafts.SingleAsync(d => d.Id == id);
        draft.OwnerId.ShouldBe(_agent.PresenterId);
        draft.Name.ShouldBe("line.png");
        draft.BlobKey.ShouldBe($"picture-drafts/{id}");
        draft.SizeBytes.ShouldBe(FakeRenderEngine.PNG.Length);
        draft.Width.ShouldBe(FakeRenderEngine.WIDTH);
        draft.ExpiresAt.ShouldBe(draft.CreatedAt + TimeSpan.FromHours(24));
        draft.UsedInDeckId.ShouldBeNull();
        (await Factory.Services.GetRequiredService<IBlobStore>().ExistsAsync(draft.BlobKey, CancellationToken.None)).ShouldBeTrue();
    }

    [Test]
    public async Task Call_WhenThePageRefuses_ShouldPassItsWordsOn()
    {
        const string Words = "data.rows[2].label: at most 24 characters";
        _draws.Failure = _ => new RenderingFailedException(Words);

        var result = await CallAsync(Picture("waterfall"));

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe(Words);
    }

    [Test]
    public async Task Call_WhenAScreenshotWasNotSent_ShouldNameIt()
    {
        const string Call = """{"picture":{"kind":"phones","data":{"screens":[{"image":"shot.png"},{"image":"pay.jpg"},{"image":"shot.png"}]}}}""";

        var both = await CallAsync(Call);
        _previews.Upload("pay.jpg");
        var one = await CallAsync(Call);

        McpWire.TextOf(both).ShouldBe("images: \"shot.png\" and \"pay.jpg\" weren't uploaded. Send them to the image address, then call image_guide again.");
        McpWire.TextOf(one).ShouldBe("images: \"shot.png\" wasn't uploaded. Send it to the image address, then call image_guide again.");
        IsError(one).ShouldBeTrue();
        Drawn.ShouldBeEmpty();

        _previews.Upload("shot.png");
        var sent = await CallAsync(Call);

        IsError(sent).ShouldBeFalse(sent.GetRawText());
        Drawn.ShouldHaveSingleItem().FileNames.ShouldBe(["shot.png", "pay.jpg"]);
    }

    [TestCase("../shot.png", "images: \"../shot.png\" must be a file name with no folder")]
    [TestCase("shot.svg", "images: \"shot.svg\" must be a png, jpg, jpeg or webp file")]
    public async Task Call_WhenAnImageNameCannotBeAFile_ShouldRefuse(string name, string refusal)
    {
        _previews.Upload(name);

        var result = await CallAsync(Json(new { picture = new { kind = "browser", data = new { image = name } } }));

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe(refusal);
        Drawn.ShouldBeEmpty();
    }

    [Test]
    public async Task Call_WhenKindsDiffer_ShouldRefuse()
    {
        var result = await CallAsync("""{"kind":"slope","picture":{"kind":"line","data":{}}}""");

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("kind: the picture says \"line\"");
        Drawn.ShouldBeEmpty();
    }

    [TestCase("""{"kind":"pie"}""")]
    [TestCase("""{"kind":"pie","picture":{"data":{}}}""")]
    public async Task Call_WhenTheKindArgumentIsNoKind_ShouldRefuse(string arguments)
    {
        var result = await CallAsync(arguments);

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldStartWith("kind: no picture called 'pie'.");
        Drawn.ShouldBeEmpty();
    }

    [Test]
    public async Task Call_WhenThePictureIsText_ShouldRefuseIt()
    {
        var result = await CallAsync("""{"picture":"{\"kind\":\"line\",\"data\":{}}"}""");

        IsError(result).ShouldBeTrue(result.GetRawText());
        McpWire.TextOf(result).ShouldBe("picture: must be an object");
        Drawn.ShouldBeEmpty();
    }

    [TestCase("""{"kind":"line","deck":"DECK"}""")]
    [TestCase("""{"deck":"DECK","picture":{"kind":"line","data":{}}}""")]
    public async Task Call_WhenTheCallerCannotEditTheDeck_ShouldNotFindIt(string arguments)
    {
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var deck = await DeckSeed.CreateDeckAsync(alex);

        var result = await CallAsync(arguments.Replace("DECK", deck, StringComparison.Ordinal));

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("Deck not found");
        Drawn.ShouldBeEmpty();
        _previews.Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task Call_WhenTheDataIsAMegabyte_ShouldDrawAllOfIt()
    {
        // The MCP endpoint takes a request of 1 MiB, so this is about the most that reaches the tool.
        var text = new string('x', 1_000_000);

        var result = await CallAsync(Json(new { picture = new { kind = "code", data = new { text } } }));

        IsError(result).ShouldBeFalse(result.GetRawText());
        Drawn.ShouldHaveSingleItem().PictureJson.ShouldContain(text);
    }

    [Test]
    public async Task Call_WhenTheServerCannotDraw_ShouldSayWhy()
    {
        _draws.Failure = _ => new DrawBusyException();
        var busy = await CallAsync(Picture("line"));
        _draws.Failure = _ => new RendererUnavailableException("Run playwright install chromium.");
        var unavailable = await CallAsync(Picture("line"));
        _draws.Failure = _ => new TimeoutException();
        var slow = await CallAsync(Picture("line"));
        _draws.Failure = _ =>
        {
            Clock.Advance(TimeSpan.FromSeconds(50));
            return new TimeoutException();
        };
        var late = await CallAsync(Picture("line"));

        McpWire.TextOf(busy).ShouldBe("The server is busy drawing other previews. Call image_guide again in a minute.");
        McpWire.TextOf(unavailable).ShouldBe("The server couldn't draw the picture. Tell the person, and don't install a browser.");
        McpWire.TextOf(slow).ShouldBe("The picture took too long to draw.");
        McpWire.TextOf(late).ShouldBe("The picture wasn't drawn. Call image_guide again with the same picture.");
        new[] { busy, unavailable, slow, late }.Select(IsError).ShouldBe([true, true, true, true]);
    }

    [Test]
    public async Task Call_WhenTheDraftCannotBeSaved_ShouldDeleteItsFile()
    {
        var deleted = new List<string>();
        _deletes.Before = key =>
        {
            deleted.Add(key);
            return Task.CompletedTask;
        };
        _hook.Before = sql =>
        {
            _hook.Break = sql.Contains("INSERT INTO \"PictureDrafts\"", StringComparison.Ordinal);
            return Task.CompletedTask;
        };

        var result = await CallAsync(Picture("line"));

        IsError(result).ShouldBeTrue(result.GetRawText());
        var key = deleted.ShouldHaveSingleItem();
        key.ShouldStartWith("picture-drafts/img_");
        (await Factory.Services.GetRequiredService<IBlobStore>().ExistsAsync(key, CancellationToken.None)).ShouldBeFalse();
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Add_WhenThePutStoresAndThenThrows_ShouldDeleteTheFileAndThrowThePutsError(bool deleteFails)
    {
        var stored = new List<string>();
        var lost = new IOException("the put's answer was lost");
        _deletes.AfterPut = key =>
        {
            stored.Add(key);
            return Task.FromException(lost);
        };
        _deletes.Before = _ => deleteFails ? Task.FromException(new InvalidOperationException("no delete")) : Task.CompletedTask;
        using var scope = Factory.Services.CreateScope();
        var writer = scope.ServiceProvider.GetRequiredService<PictureDraftWriter>();
        var picture = new RenderedPicture(FakeRenderEngine.PNG.ToArray(), FakeRenderEngine.WIDTH, FakeRenderEngine.HEIGHT);

        var error = await Should.ThrowAsync<IOException>(() => writer.AddAsync(_agent.PresenterId, "line.png", picture));

        error.ShouldBeSameAs(lost);
        var key = stored.ShouldHaveSingleItem();
        (await Factory.Services.GetRequiredService<IBlobStore>().ExistsAsync(key, CancellationToken.None)).ShouldBe(deleteFails);
    }

    [GeneratedRegex(@"\Aimg_[0-9A-Za-z]{10}\z")]
    private static partial Regex DraftId();

    private static string Picture(string kind) => Json(new { picture = new { kind, data = new { } } });

    private static string Json(object value) => JsonSerializer.Serialize(value);

    private static bool IsError(JsonElement result) => result.TryGetProperty("isError", out var error) && error.GetBoolean();

    // Every answer is checked for words that send an agent to a browser.
    private async Task<JsonElement> CallAsync(string arguments)
    {
        var result = await McpWire.CallToolAsync(Factory, _agent.Tokens.AccessToken, "image_guide", arguments);
        foreach (var block in result.GetProperty("content").EnumerateArray().Where(block => block.GetProperty("type").GetString() == "text"))
        {
            BrowserWords.ShouldNotAppearIn(Readable(block.GetProperty("text").GetString()!));
        }
        return result;
    }

    // A JSON answer written without escapes, so an apostrophe in the allowed words reads as one.
    private static string Readable(string text)
    {
        if (!text.StartsWith('{'))
        {
            return text;
        }
        using var json = JsonDocument.Parse(text);
        return JsonSerializer.Serialize(json.RootElement, UNESCAPED);
    }
}
