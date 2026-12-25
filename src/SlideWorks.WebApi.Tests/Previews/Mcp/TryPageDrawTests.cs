using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Mcp;

// try_page with server previews on, over the wire, with fake previews and a fake drawing.
[TestFixture]
[CancelAfter(60000)]
public class TryPageDrawTests : PreviewsOnFixture
{
    private const string BUSY = "The server is busy drawing other previews. Call try_page again in a minute.";
    private const string UNAVAILABLE = "The server couldn't draw the slides. Tell the person, and don't install a browser.";

    private static readonly JsonSerializerOptions UNESCAPED = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private readonly FakeServerDraws _draws = new();
    private readonly HeldDraws _held;
    private RecordingPreviews _previews = new();
    private int _before;

    public TryPageDrawTests() => _held = new HeldDraws(_draws);

    protected override Action<IServiceCollection>? ConfigureTestServices
    {
        get
        {
            var queue = base.ConfigureTestServices;
            return services =>
            {
                queue!(services);
                services.AddSingleton<IServerDraws>(_held);
                services.AddScoped<IPreviews>(_ => _previews);
            };
        }
    }

    // This test's page slide drawings, as "<number>".
    private IReadOnlyList<string> Drawings => [.. _draws.Calls.Skip(_before).Select(call => call.Split(':')[^1])];

    [SetUp]
    public void StartClean()
    {
        _previews = new RecordingPreviews();
        _draws.Failure = null;
        _draws.Findings = [];
        _held.Release();
        _before = _draws.Calls.Count;
    }

    [Test]
    public async Task Call_WhenNoSlides_ShouldGiveStepsAndAnUploadAddress()
    {
        var page = await MakePageAsync(Client, "draw-steps");

        var result = await CallAsync(Json(new { page }));

        IsError(result).ShouldBeFalse();
        var structured = result.GetProperty("structuredContent");
        structured.GetProperty("upload_url").GetString().ShouldBe(FakePreviews.UPLOAD_URL);
        var steps = structured.GetProperty("steps").EnumerateArray().Select(step => step.GetString()!).ToList();
        steps.ShouldContain(step => step.Contains($"curl --fail-with-body -T chart.png \"{FakePreviews.UPLOAD_URL}/chart.png\""));
        steps.ShouldContain(step => step.Contains("plus title and slides"));
        steps.ShouldContain(step => step.Contains("only they can open it, and it works for 24 hours"));
        var text = McpWire.TextOf(result);
        text.ShouldContain("Don't call create_deck: a preview makes no deck. SlideWorks keeps the slides, images and pictures for 24 hours, where only the person can open them.\n");
        text.ShouldNotContain("nothing is saved in SlideWorks");
        steps.ShouldContain(step => step.Contains("The address works for 60 minutes; calling try_page without slides gives a new one."));
        text.ShouldContain("## Page\n\nSaved words.\n");
        _previews.Fake.Calls.ShouldBe([$"open:{page}"]);
        Drawings.ShouldBeEmpty();
    }

    [Test]
    public async Task Call_WhenFourSlides_ShouldReturnFourPicturesAndTheLink()
    {
        _draws.Findings = [new SlideFinding(1, FindingRule.Overflow, FindingSeverity.Error, FindingSource.Measured, "quote", "Shorten it.")];

        // The slides as a JSON array on the wire.
        var result = await CallAsync($$"""{"text":"Four slides.","title":"Release numbers","slides":[{{Quote("One")}},{{Quote("Two")}},{{Quote("Three")}},{{Quote("Four")}}]}""");

        IsError(result).ShouldBeFalse(result.GetRawText());
        Images(result).ShouldBe(4);
        var structured = result.GetProperty("structuredContent");
        Numbers(structured, "pictures").ShouldBe([1, 2, 3, 4]);
        Numbers(structured, "not_drawn").ShouldBeEmpty();
        structured.GetProperty("refused").GetArrayLength().ShouldBe(0);
        structured.GetProperty("slides").GetInt32().ShouldBe(4);
        structured.GetProperty("url").GetString().ShouldBe($"{TestAppFactory.PUBLIC_URL}/previews/{FakePreviews.ID}");
        structured.GetProperty("expires_in_seconds").GetInt32().ShouldBe(86_400);
        structured.GetProperty("findings")[0].GetProperty("rule").GetString().ShouldBe("overflow");
        structured.GetProperty("next").GetString()!.ShouldContain("only they can open it, and it works for 24 hours");
        _previews.Fake.Started!.Title.ShouldBe("Release numbers");
        _previews.Fake.Started.Slides.Select(slide => slide.Layout).ShouldBe(["quote", "quote", "quote", "quote"]);
        _previews.Fake.Calls[0].ShouldBe("open:new");
        _previews.Fake.Calls[^1].ShouldBe("end:done");
    }

    [Test]
    public async Task Call_WhenOneSlideIsRefused_ShouldDrawTheRest()
    {
        const string NoQuote = """{"layout":"quote","slots":{"attribution":"Sam Rivera"}}""";
        const string WrongType = """{"layout":5,"slots":{}}""";

        var result = await CallAsync(Slides(Quote("One"), NoQuote, Quote("Three"), WrongType, "\"words\""));

        IsError(result).ShouldBeFalse(result.GetRawText());
        var structured = result.GetProperty("structuredContent");
        Numbers(structured, "pictures").ShouldBe([1, 3]);
        Refused(structured).Select(refusal => refusal.Number).ShouldBe([2, 4, 5]);
        Refused(structured)[0].Error.ShouldContain("quote");
        Refused(structured)[1].Error.ShouldBe("slide: not in the shape add_slides takes it");
        Refused(structured)[2].Error.ShouldBe("slide: must be an object");
        Drawings.ShouldBe(["1", "3"]);
        // The refused slides go to the draft page as null, so they don't fail the others there.
        using var sent = JsonDocument.Parse(_previews.Fake.Started!.SlidesJson);
        sent.RootElement.EnumerateArray().Select(slide => slide.ValueKind == JsonValueKind.Null).ShouldBe([false, true, false, true, true]);
    }

    [Test]
    public async Task Call_WhenARefusedSlideIsNestedTooDeepToDraw_ShouldSendNullInItsPlace()
    {
        // The draft endpoint reads JSON 32 deep at most, and refuses the whole request past that.
        var deep = """{"layout":"quote","slots":{"quote":""" + new string('[', 40) + new string(']', 40) + "}}";

        var result = await CallAsync(Slides(Quote("One"), deep));

        var structured = result.GetProperty("structuredContent");
        Numbers(structured, "pictures").ShouldBe([1]);
        Refused(structured).Select(refusal => refusal.Number).ShouldBe([2]);
        using var sent = JsonDocument.Parse(_previews.Fake.Started!.SlidesJson, new JsonDocumentOptions { MaxDepth = 32 });
        sent.RootElement[1].ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Call_WhenAnAcceptedSlideHasAnUnknownPropertyNestedTooDeep_ShouldLeaveItOut()
    {
        var quote = Quote("Two");
        var deep = quote[..^1] + ",\"extra\":" + new string('[', 40) + new string(']', 40) + "}";

        var result = await CallAsync(Slides(Quote("One"), deep));

        Numbers(result.GetProperty("structuredContent"), "pictures").ShouldBe([1, 2]);
        using var sent = JsonDocument.Parse(_previews.Fake.Started!.SlidesJson, new JsonDocumentOptions { MaxDepth = 32 });
        var slide = sent.RootElement[1];
        slide.GetProperty("slots").GetProperty("quote").GetString().ShouldBe("Two");
        slide.TryGetProperty("extra", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Call_WhenTheTitleHasControlCharacters_ShouldLeaveThemOut()
    {
        var result = await CallAsync(Json(new { text = "Words.", title = "Release\0 num\u0001bers", slides = new[] { new { layout = "quote" } } }));

        result.GetProperty("structuredContent").GetProperty("slides").GetInt32().ShouldBe(1);
        _previews.Fake.Started!.Title.ShouldBe("Release numbers");
    }

    [Test]
    public async Task Call_WhenASlideFailsToDraw_ShouldReportItAndDrawTheRest()
    {
        _draws.Failure = call => call.EndsWith(":2", StringComparison.Ordinal) ? new RenderingFailedException("boom") : null;

        var result = await CallAsync(Slides(Quote("One"), Quote("Two"), Quote("Three")));

        var structured = result.GetProperty("structuredContent");
        Numbers(structured, "pictures").ShouldBe([1, 3]);
        Numbers(structured, "not_drawn").ShouldBeEmpty();
        Refused(structured).ShouldBe([(2, "Rendering failed: boom")]);
        _previews.Fake.Calls.ShouldContain("failed:2");
        _previews.Fake.Calls[^1].ShouldBe("end:done");
    }

    [Test]
    public async Task Call_WhenASlideOutlastsItsOwnLimit_ShouldGoOnToTheNext()
    {
        _draws.Failure = call => call.EndsWith(":1", StringComparison.Ordinal) ? new TimeoutException() : null;

        var result = await CallAsync(Slides(Quote("One"), Quote("Two")));

        var structured = result.GetProperty("structuredContent");
        Numbers(structured, "pictures").ShouldBe([2]);
        Refused(structured).ShouldBe([(1, "Rendering failed: the slide took too long to draw.")]);
    }

    [Test]
    public async Task Call_WhenEverySlideIsRefused_ShouldSayItIsAnError()
    {
        const string Unknown = """{"layout":"nope","slots":{}}""";

        var result = await CallAsync(Slides(Unknown, Unknown));

        IsError(result).ShouldBeTrue();
        Images(result).ShouldBe(0);
        var structured = result.GetProperty("structuredContent");
        Refused(structured).Select(refusal => refusal.Number).ShouldBe([1, 2]);
        structured.GetProperty("next").GetString()!.ShouldStartWith("Fix what `refused` names");
        Drawings.ShouldBeEmpty();
        _previews.Fake.Calls[^1].ShouldBe("end:done");
    }

    [Test]
    public async Task Call_WhenAnImageWasNotSent_ShouldNameTheSlideAndTheFile()
    {
        _previews.Fake.Upload("img_Ab3dE5gH7j");

        var result = await CallAsync(Slides(Picture("img_Ab3dE5gH7j"), Quote("Two"), Picture("chart.png")));

        var structured = result.GetProperty("structuredContent");
        Numbers(structured, "pictures").ShouldBe([1, 2]);
        Refused(structured).ShouldBe([(3, "Slide 3: chart.png wasn't uploaded. Send it to the image address, then call try_page again.")]);
        _previews.Fake.Started!.Slides[2].Refusal.ShouldNotBeNull();
        Drawings.ShouldBe(["1", "2"]);
    }

    [TestCase(12, "Slides 1 to 6 are attached. Slides 7 to 12 weren't drawn. Call try_page again with the same slides: the finished ones are kept.")]
    [TestCase(7, "Slides 1 to 6 are attached. Slide 7 wasn't drawn. Call try_page again with the same slides: the finished ones are kept.")]
    public async Task Call_WhenTimeRunsOut_ShouldNameTheSlidesLeft(int count, string next)
    {
        // Six drawings of this length fill the call's 50 seconds.
        _draws.Failure = _ =>
        {
            Clock.Advance(TimeSpan.FromSeconds(8.5));
            return null;
        };
        var call = Slides([.. Enumerable.Range(1, count).Select(number => Quote($"Number {number}"))]);

        var first = await CallAsync(call);

        var structured = first.GetProperty("structuredContent");
        structured.GetProperty("next").GetString().ShouldBe(next);
        Numbers(structured, "pictures").ShouldBe([1, 2, 3, 4, 5, 6]);
        Numbers(structured, "not_drawn").ShouldBe(Enumerable.Range(7, count - 6));
        IsError(first).ShouldBeFalse();
        _previews.Fake.Calls[^1].ShouldBe("end:stopped");
        _draws.Waits.Skip(_before).First().ShouldBe(TimeSpan.FromSeconds(50));
        _draws.Waits.Skip(_before).Last().ShouldBe(TimeSpan.FromSeconds(7.5));

        _before = _draws.Calls.Count;
        var second = await CallAsync(call);

        Numbers(second.GetProperty("structuredContent"), "pictures").ShouldBe(Enumerable.Range(1, count));
        Numbers(second.GetProperty("structuredContent"), "not_drawn").ShouldBeEmpty();
        Images(second).ShouldBe(count);
        Drawings.ShouldBe(Enumerable.Range(7, count - 6).Select(number => $"{number}"));
    }

    [Test]
    public async Task Call_WhenTheWaitEndsWithTheCall_ShouldSayTimeRanOut()
    {
        _draws.Failure = _ =>
        {
            Clock.Advance(TimeSpan.FromSeconds(50));
            return new TimeoutException();
        };

        var result = await CallAsync(Slides(Quote("One"), Quote("Two")));

        IsError(result).ShouldBeTrue();
        result.GetProperty("structuredContent").GetProperty("next").GetString()
            .ShouldBe("Slides 1 and 2 weren't drawn. Call try_page again with the same slides.");
        Drawings.ShouldBe(["1"]);
    }

    [Test]
    public async Task Call_WhenTheServerIsBusy_ShouldSaySo()
    {
        _draws.Failure = _ => new DrawBusyException();

        var result = await CallAsync(Slides(Quote("One"), Quote("Two")));

        IsError(result).ShouldBeTrue();
        var structured = result.GetProperty("structuredContent");
        structured.GetProperty("next").GetString().ShouldBe(BUSY);
        Numbers(structured, "not_drawn").ShouldBe([1, 2]);
        _previews.Fake.Calls[^1].ShouldBe("end:stopped");
    }

    [Test]
    public async Task Call_WhenNoBrowserStarts_ShouldNotAskForAnInstall()
    {
        _draws.Failure = _ => new RendererUnavailableException("Run playwright install chromium.");

        var result = await CallAsync(Slides(Quote("One")));

        IsError(result).ShouldBeTrue();
        result.GetProperty("structuredContent").GetProperty("next").GetString().ShouldBe(UNAVAILABLE);
        _previews.Fake.Calls[^1].ShouldBe("end:stopped");
    }

    [Test]
    public async Task Call_WhenANewerCallTookOver_ShouldSaySo()
    {
        _draws.Failure = _ =>
        {
            _previews.Fake.Supersede();
            return null;
        };

        var result = await CallAsync(Slides(Quote("One"), Quote("Two")));

        Images(result).ShouldBe(0);
        result.GetProperty("structuredContent").GetProperty("next").GetString().ShouldBe("A newer preview of this page replaced this one.");
        Drawings.ShouldBe(["1"]);
    }

    [Test]
    public async Task Call_WhenTheDrawingNodeFindsTheRunReplaced_ShouldNotFailTheSlide()
    {
        _draws.Failure = _ => new RenderingFailedException(DrawSteps.REPLACED);

        var result = await CallAsync(Slides(Quote("One"), Quote("Two")));

        var structured = result.GetProperty("structuredContent");
        structured.GetProperty("next").GetString().ShouldBe("A newer preview of this page replaced this one.");
        structured.GetProperty("refused").GetArrayLength().ShouldBe(0);
        _previews.Fake.Calls.ShouldNotContain("failed:1");
        _previews.Fake.Calls.ShouldContain("drawing:1");
        Drawings.ShouldBe(["1"]);
    }

    [Test]
    public async Task Call_WhenTheDrawingThrows_ShouldStillEndTheRun()
    {
        _draws.Failure = _ => new InvalidOperationException("A bug.");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        await McpWire.SendToolCallAsync(Factory, agent.Tokens.AccessToken, "try_page", Slides(Quote("One")));

        (await BoundedAsync(_previews.Ended)).ShouldBe((false, false));
    }

    [Test]
    public async Task Call_WhenTheClientCancels_ShouldEndTheRunWithATokenOfItsOwn()
    {
        _held.Hold = 1;
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        using var http = Factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp")
        {
            Content = new StringContent(
                $$$"""{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"try_page","arguments":{{{Slides(Quote("One"))}}}}}""",
                Encoding.UTF8,
                "application/json"),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", agent.Tokens.AccessToken);
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");
        using var client = new CancellationTokenSource();
        var call = http.SendAsync(request, client.Token);
        await BoundedAsync(_held.Held.Task);

        await client.CancelAsync();

        (await BoundedAsync(_previews.Ended)).ShouldBe((false, false));
        await Should.ThrowAsync<Exception>(async () => (await call).EnsureSuccessStatusCode());
    }

    [Test]
    public async Task Call_WhenShortNameIsAmbiguous_ShouldAnswerCandidates()
    {
        const string ShortName = "draw-twice";
        var mine = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName);
        var theirs = await PageRowSeed.PageAsync(Factory, TestUser.Alex, ShortName, visibility: Features.Pages.Visibility.Public);

        var result = await CallAsync(Json(new { page = ShortName, title = "Release numbers", slides = new[] { new { layout = "quote" } } }));

        McpWire.TextOf(result).ShouldStartWith($"More than one page is called '{ShortName}'. Ask the person which one they mean, then call try_page with its id.");
        result.GetProperty("structuredContent").GetProperty("candidates").EnumerateArray().Select(c => c.GetProperty("id").GetString())
            .ShouldBe([mine, theirs], ignoreOrder: true);
        _previews.Fake.Calls.ShouldBeEmpty();
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Call_WhenTheTextIsTooLong_ShouldRefuse(bool withSlides)
    {
        var text = new string('a', 50_001);

        var result = await CallAsync(withSlides ? Json(new { text, title = "Long", slides = new[] { new { layout = "quote" } } }) : Json(new { text }));

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("text_invalid (text): The text is 50,001 characters. The limit is 50,000.");
        _previews.Fake.Calls.ShouldBeEmpty();
    }

    [TestCase("""{"text":"Words.","slides":[{"layout":"quote","slots":{}}]}""", "title")]
    [TestCase("""{"text":"Words.","title":"None","slides":[]}""", "slides: at least 1")]
    public async Task Call_WhenTheSlidesAsAWholeAreRefused_ShouldOpenNoPreview(string arguments, string refusal)
    {
        var result = await CallAsync(arguments);

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldContain(refusal);
        _previews.Fake.Calls.ShouldBeEmpty();
    }

    [TestCase(new[] { 7 }, "Slide 7")]
    [TestCase(new[] { 7, 8 }, "Slides 7 and 8")]
    [TestCase(new[] { 2, 4, 5, 6, 9 }, "Slides 2, 4 to 6 and 9")]
    public void Words_WhenSlidesAreNamed_ShouldReadAsARange(int[] numbers, string words)
    {
        WebApi.Features.Previews.Mcp.SlideNumbers.Words(numbers).ShouldBe(words);
    }

    // The task's result, or a failure when it isn't there within the usual limit.
    private static async Task<T> BoundedAsync<T>(Task<T> task)
    {
        (await Task.WhenAny(task, Task.Delay(Gate.DefaultLimit))).ShouldBe(task, "Nothing happened within the limit.");
        return await task;
    }

    private static string Quote(string words) => Json(new { layout = "quote", slots = new { quote = words, attribution = "Sam Rivera" } });

    private static string Picture(string image)
        => Json(new { layout = "image", slots = new { headline = "Numbers", image = new { image, alt = "A chart" } } });

    private static string Slides(params string[] slides)
        => $$"""{"text":"Some slides.","title":"Release numbers","slides":[{{string.Join(",", slides)}}]}""";

    private static string Json(object value) => JsonSerializer.Serialize(value);

    private static bool IsError(JsonElement result) => result.TryGetProperty("isError", out var error) && error.GetBoolean();

    private static int Images(JsonElement result)
        => result.GetProperty("content").EnumerateArray().Count(block => block.GetProperty("type").GetString() == "image");

    private static List<int> Numbers(JsonElement structured, string name)
        => structured.GetProperty(name).EnumerateArray().Select(number => number.GetInt32()).ToList();

    private static List<(int Number, string Error)> Refused(JsonElement structured)
        => structured.GetProperty("refused").EnumerateArray()
            .Select(refusal => (refusal.GetProperty("number").GetInt32(), refusal.GetProperty("error").GetString()!))
            .ToList();

    private async Task<JsonElement> CallAsync(string arguments)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "try_page", arguments);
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

    private static async Task<string> MakePageAsync(HttpClient owner, string shortName)
    {
        using var response = await owner.PostAsJsonAsync("/api/pages", new { name = "Release numbers", shortName, purpose = "Checks.", text = "Saved words." });
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }
}
