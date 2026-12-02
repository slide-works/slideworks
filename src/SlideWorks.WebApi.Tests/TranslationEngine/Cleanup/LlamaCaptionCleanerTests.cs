using System.Net;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Captions;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Cleanup;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Cleanup;

// The real cleaner (contract C1) over a scripted HTTP handler, with a FakeTimeProvider stepped past LateMs.
[TestFixture]
public class LlamaCaptionCleanerTests
{
    private const int LATE_MS = 5000;

    private ScriptedCleanupHandler _handler = null!;
    private FakeTimeProvider _clock = null!;

    [SetUp]
    public void Create()
    {
        _handler = new ScriptedCleanupHandler();
        _clock = new FakeTimeProvider();
    }

    [TearDown]
    public void Dispose() => _handler.Dispose();

    [Test]
    public async Task CleanAsync_WhenModelReturnsDifferentText_ShouldReturnCleaned()
    {
        _handler.Content = "{\"text\":\"Run kubectl apply.\"}";

        var result = await Cleaner().CleanAsync(Request("um run cube control apply"), CancellationToken.None);

        (result.Outcome, result.Text, result.ModelId).ShouldBe((CleanupOutcome.Cleaned, "Run kubectl apply.", "cleanup"));
    }

    [Test]
    public async Task CleanAsync_WhenModelReturnsSameTextAfterTrim_ShouldReturnUnchangedWithTheInput()
    {
        _handler.Content = "{\"text\":\"  Hello there.\"}";

        var result = await Cleaner().CleanAsync(Request("Hello there. "), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((CleanupOutcome.Unchanged, "Hello there. "));
    }

    [Test]
    public async Task CleanAsync_WhenModelReturnsEmptyText_ShouldReturnEmpty()
    {
        _handler.Content = "{\"text\":\"\"}";

        var result = await Cleaner().CleanAsync(Request("hmm"), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((CleanupOutcome.Empty, ""));
    }

    [Test]
    public async Task CleanAsync_WhenServerAnswers500_ShouldReturnFailedWithTheInput()
    {
        _handler.Status = HttpStatusCode.InternalServerError;

        var result = await Cleaner().CleanAsync(Request("hello"), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((CleanupOutcome.Failed, "hello"));
    }

    [Test]
    public async Task CleanAsync_WhenReplyIsNotJson_ShouldReturnFailed()
    {
        _handler.RawReply = "<html>oops</html>";

        var result = await Cleaner().CleanAsync(Request("hello"), CancellationToken.None);

        result.Outcome.ShouldBe(CleanupOutcome.Failed);
    }

    [Test]
    public async Task CleanAsync_WhenContentIsNotTheJsonShape_ShouldReturnFailed()
    {
        _handler.Content = "just some words";

        var result = await Cleaner().CleanAsync(Request("hello"), CancellationToken.None);

        result.Outcome.ShouldBe(CleanupOutcome.Failed);
    }

    [TestCase("```json\n{\"text\":\"Run kubectl apply.\"}\n```")]
    [TestCase("```\n{\"text\":\"Run kubectl apply.\"}\n```")]
    public async Task CleanAsync_WhenContentIsInsideAFence_ShouldReturnCleaned(string content)
    {
        _handler.Content = content;

        var result = await Cleaner().CleanAsync(Request("um run cube control apply"), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((CleanupOutcome.Cleaned, "Run kubectl apply."));
    }

    [Test]
    public async Task CleanAsync_WhenReplyHasNoChoices_ShouldReturnFailed()
    {
        _handler.RawReply = "{\"choices\":[]}";

        var result = await Cleaner().CleanAsync(Request("hello"), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((CleanupOutcome.Failed, "hello"));
    }

    [Test]
    public async Task CleanAsync_WhenContentLacksText_ShouldReturnFailed()
    {
        _handler.Content = "{\"other\":\"x\"}";

        var result = await Cleaner().CleanAsync(Request("hello"), CancellationToken.None);

        result.Outcome.ShouldBe(CleanupOutcome.Failed);
    }

    [Test]
    public async Task CleanAsync_WhenConnectionRefused_ShouldReturnFailed()
    {
        _handler.Refuse = true;

        var result = await Cleaner().CleanAsync(Request("hello"), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((CleanupOutcome.Failed, "hello"));
    }

    [Test]
    public async Task CleanAsync_WhenHeldPastLateMs_ShouldReturnTimedOutWithTheInput()
    {
        _handler.Hold();
        var call = Cleaner().CleanAsync(Request("hello"), CancellationToken.None);
        await Bounded(_handler.WhenArrived);

        _clock.Advance(TimeSpan.FromMilliseconds(LATE_MS + 1));
        var result = await Bounded(call);

        (result.Outcome, result.Text).ShouldBe((CleanupOutcome.TimedOut, "hello"));
        result.Ms.ShouldBeGreaterThanOrEqualTo(LATE_MS);
    }

    [Test]
    public async Task CleanAsync_WhenEndpointIsEmpty_ShouldReturnOffWithoutCallingTheServer()
    {
        var cleaner = Cleaner(endpoint: null);

        var result = await cleaner.CleanAsync(Request("hello"), CancellationToken.None);

        (cleaner.Enabled, result.Outcome, result.Text, result.ModelId, _handler.Bodies.Count).ShouldBe((false, CleanupOutcome.Off, "hello", null, 0));
    }

    [Test]
    public async Task CleanAsync_WhenCalled_ShouldSendSlideLinesCorrectionsRecentFinalsAndSchema()
    {
        var request = new CleanupRequest("cube control apply", "en", ["Deploy with kubectl"], ["first line", "second line"], [new DeckCorrection("cube control", "kubectl")]);

        await Cleaner().CleanAsync(request, CancellationToken.None);

        var body = _handler.Bodies.ShouldHaveSingleItem();
        var user = body.GetProperty("messages")[1].GetProperty("content").GetString()!;
        user.ShouldContain("Deploy with kubectl");
        user.ShouldContain("cube control => kubectl");
        user.IndexOf("first line", StringComparison.Ordinal).ShouldBeLessThan(user.IndexOf("second line", StringComparison.Ordinal));
        user.TrimEnd().ShouldEndWith("cube control apply");
        body.GetProperty("temperature").GetDouble().ShouldBe(0);
        var format = body.GetProperty("response_format");
        (format.GetProperty("type").GetString(), format.GetProperty("json_schema").GetProperty("name").GetString(),
                format.GetProperty("json_schema").GetProperty("schema").GetProperty("required")[0].GetString())
            .ShouldBe(("json_schema", "cleaned", "text"));
    }

    [Test]
    public async Task CleanAsync_WhenCallerCancels_ShouldThrow()
    {
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(() => Cleaner().CleanAsync(Request("hello"), cancelled.Token));
    }

    [Test]
    public async Task CleanAsync_WhenParallelIsOne_ShouldQueueTheSecondCallUntilTheFirstFinishes()
    {
        _handler.Hold();
        var cleaner = Cleaner();
        var first = cleaner.CleanAsync(Request("one"), CancellationToken.None);
        await Bounded(_handler.WhenArrived);

        var second = cleaner.CleanAsync(Request("two"), CancellationToken.None);
        var queued = _handler.Bodies.Count;
        _handler.Release();
        await Bounded(first);
        await Bounded(second);

        (queued, _handler.Bodies.Count).ShouldBe((1, 2));
    }

    private LlamaCaptionCleaner Cleaner(string? endpoint = "http://llm-cleanup.test")
    {
        var values = new Dictionary<string, string?>
        {
            ["Captions:Cleanup:Endpoint"] = endpoint,
            ["Captions:Cleanup:LateMs"] = LATE_MS.ToString(),
        };
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(values).Build();
        return new LlamaCaptionCleaner(new CleanupSettings(configuration), new HandlerFactory(_handler), _clock);
    }

    private static CleanupRequest Request(string text) => new(text, "en", [], [], new List<DeckCorrection>());

    private static async Task<T> Bounded<T>(Task<T> task)
    {
        (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(10)))).ShouldBeSameAs(task);
        return await task;
    }

    private static async Task Bounded(Task task)
    {
        (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(10)))).ShouldBeSameAs(task);
        await task;
    }

    private sealed class HandlerFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false) { Timeout = Timeout.InfiniteTimeSpan };
    }
}
