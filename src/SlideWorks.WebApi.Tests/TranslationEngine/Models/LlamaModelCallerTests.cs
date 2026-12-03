using System.Text.Json;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Models;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Models;

// The real IModelCaller (SW-943 K3) over FakeLlamaServer, with the fixture's FakeTimeProvider stepped past TimeoutMs.
// The fixture shares one app, so each test resets the fake server and the recorded metrics when it is done.
[TestFixture]
public class LlamaModelCallerTests : ApiTestFixture
{
    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(10);

    private readonly FakeLlamaServer _llama = new();

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _llama,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => FakeTranslationMetrics.AddTo;

    private IModelCaller Caller => Factory.Services.GetRequiredService<IModelCaller>();

    private FakeTranslationMetrics Metrics => Factory.Services.GetRequiredService<FakeTranslationMetrics>();

    [TearDown]
    public void ResetFakes()
    {
        _llama.Reset();
        Metrics.Reset();
    }

    [OneTimeTearDown]
    public void DisposeLlama() => _llama.Dispose();

    [Test]
    public async Task CallAsync_WhenHyMt2_ShouldSendGlossaryAndContextInPrompt()
    {
        var context = new TranslationContext(["Next we look at the release train."], [new GlossaryTerm("release train", "ขบวนรีลีส")], ["The train leaves every Tuesday."]);

        var result = await Caller.CallAsync(TranslationTestModels.HY, Request("So what happens if you miss it?", "en", "th", context), CancellationToken.None);

        var prompt = _llama.RequestsTo(TranslationTestModels.HY_HOST).ShouldHaveSingleItem().GetProperty("messages")[0].GetProperty("content").GetString()!;
        prompt.ShouldContain("Next we look at the release train.");
        prompt.ShouldContain("The train leaves every Tuesday.");
        prompt.ShouldContain("release train translates to ขบวนรีลีส");
        prompt.ShouldContain("into Thai,");
        prompt.TrimEnd().ShouldEndWith("So what happens if you miss it?");
        (result.Outcome, result.Text, result.GlossarySent).ShouldBe((TranslationOutcome.Translated, "So what happens if you miss it? [Thai]", true));
    }

    // llama-server reuses the cached prefix of the last prompt, so what stays the same for a slide comes first and the
    // last sentences, which change on every caption, come after it, just above the instruction.
    [Test]
    public void Build_WhenHyMt2HasContext_ShouldPutRecentLinesAfterSlideLinesGlossaryAndRule()
    {
        var context = new TranslationContext(["Next we look at the release train."], [new GlossaryTerm("release train", "ขบวนรีลีส")], ["The train leaves every Tuesday."]);

        var prompt = new HyMt2Adapter().Build(Request("So what happens if you miss it?", "en", "th", context)).Body.Messages[0].Content.ShouldBeOfType<string>();

        int[] order = [.. new[] { "Next we look at the release train.", "release train translates to", "Keep code identifiers", "The train leaves every Tuesday.", "into Thai," }.Select(part => prompt.IndexOf(part, StringComparison.Ordinal))];
        order.ShouldAllBe(index => index >= 0);
        order.ShouldBeInOrder();
    }

    [Test]
    public async Task CallAsync_WhenHyMt2HasNoTerms_ShouldNotSayGlossarySent()
    {
        var result = await Caller.CallAsync(TranslationTestModels.HY, Request("Hello", "en", "th", new TranslationContext(["A slide line"], [], [])), CancellationToken.None);

        result.GlossarySent.ShouldBeFalse();
    }

    [Test]
    public async Task CallAsync_WhenTranslateGemma_ShouldSendOnlyTextAndCodes()
    {
        var context = new TranslationContext(["Next we look at the release train."], [new GlossaryTerm("release train", "ขบวนรีลีส")], ["The train leaves every Tuesday."]);

        var result = await Caller.CallAsync(TranslationTestModels.GEMMA, Request("So what happens if you miss it?", "en", "th", context), CancellationToken.None);

        var body = _llama.RequestsTo(TranslationTestModels.GEMMA_HOST).ShouldHaveSingleItem();
        var kwargs = body.GetProperty("chat_template_kwargs");
        (body.GetProperty("messages")[0].GetProperty("content").GetString(), kwargs.GetProperty("source_lang_code").GetString(), kwargs.GetProperty("target_lang_code").GetString())
            .ShouldBe(("So what happens if you miss it?", "en", "th"));
        result.Text.ShouldBe("So what happens if you miss it? [th]");
        body.GetRawText().ShouldNotContain("release train");
        body.GetProperty("temperature").GetDouble().ShouldBe(0);
        body.GetProperty("max_tokens").GetInt32().ShouldBeGreaterThanOrEqualTo(64);
        (result.Outcome, result.GlossarySent).ShouldBe((TranslationOutcome.Translated, false));
    }

    // D24: the codes go in chat_template_kwargs, the text is a plain string, and nothing else is in the body.
    [Test]
    public void Build_WhenTranslateGemma_ShouldPutCodesInChatTemplateKwargs()
    {
        var built = new TranslateGemmaAdapter().Build(Request("Hello", "en", "th", TranslationContext.None));

        JsonSerializer.Serialize(built.Body).ShouldBe(
            """{"messages":[{"role":"user","content":"Hello"}],"temperature":0,"max_tokens":%MAX%,"chat_template_kwargs":{"source_lang_code":"en","target_lang_code":"th"}}"""
                .Replace("%MAX%", built.Body.MaxTokens.ToString()));
    }

    [Test]
    public void Build_WhenHyMt2_ShouldNotSendChatTemplateKwargs()
    {
        var built = new HyMt2Adapter().Build(Request("Hello", "en", "th", TranslationContext.None));

        JsonSerializer.Serialize(built.Body).ShouldBe(
            """{"messages":[{"role":"user","content":"Keep code identifiers, commands, file names and product names exactly as written.\n\nTranslate the following text into Thai, and you must ONLY output the translated result without any additional explanation:\n\nHello"}],"temperature":0,"max_tokens":%MAX%}"""
                .Replace("%MAX%", built.Body.MaxTokens.ToString()));
    }

    [Test]
    public async Task CallAsync_WhenModelLacksLanguage_ShouldReturnNotSupportedWithoutCall()
    {
        var result = await Caller.CallAsync(TranslationTestModels.HY, Request("Bonjour", "fr", "th", TranslationContext.None), CancellationToken.None);

        result.Outcome.ShouldBe(TranslationOutcome.NotSupported);
        _llama.RequestsTo(TranslationTestModels.HY_HOST).ShouldBeEmpty();
        Metrics.RecordsFor(TranslationTestModels.HY).ShouldHaveSingleItem().Outcome.ShouldBe(TranslationOutcome.NotSupported);
    }

    [Test]
    public async Task CallAsync_WhenUnknownModel_ShouldReturnNotConfigured()
    {
        var result = await Caller.CallAsync("no-such-model", Request("Hello", "en", "th", TranslationContext.None), CancellationToken.None);

        result.Outcome.ShouldBe(TranslationOutcome.NotConfigured);
        Metrics.RecordsFor("no-such-model").ShouldHaveSingleItem().Outcome.ShouldBe(TranslationOutcome.NotConfigured);
    }

    [Test]
    public async Task CallAsync_WhenHeldPastTimeout_ShouldReturnTimedOut()
    {
        _llama.Hold(TranslationTestModels.HY_HOST);
        var call = Caller.CallAsync(TranslationTestModels.HY, Request("Hello", "en", "th", TranslationContext.None), CancellationToken.None);
        await Arrived(TranslationTestModels.HY_HOST);

        Clock.Advance(TimeSpan.FromMilliseconds(4001));
        var result = await Finished(call);

        (result.Outcome, result.Text).ShouldBe((TranslationOutcome.TimedOut, null));
        result.LatencyMs.ShouldBeGreaterThanOrEqualTo(4000);
    }

    [Test]
    public async Task CallAsync_WhenSlotsBusy_ShouldCountSlotWaitInTimeout()
    {
        _llama.Hold(TranslationTestModels.GEMMA_HOST);
        var first = Caller.CallAsync(TranslationTestModels.GEMMA, Request("One", "en", "th", TranslationContext.None), CancellationToken.None);
        await Arrived(TranslationTestModels.GEMMA_HOST);
        var second = Caller.CallAsync(TranslationTestModels.GEMMA, Request("Two", "en", "th", TranslationContext.None), CancellationToken.None);

        Clock.Advance(TimeSpan.FromMilliseconds(6001));
        var waited = await Finished(second);
        var held = await Finished(first);

        (waited.Outcome, waited.SlotWaitMs).ShouldBe((TranslationOutcome.TimedOut, waited.LatencyMs));
        waited.LatencyMs.ShouldBeGreaterThanOrEqualTo(6000);
        held.Outcome.ShouldBe(TranslationOutcome.TimedOut);
        // Both timeouts fire in one Advance, so the held call may free the slot a moment before the waiter's own timeout is
        // seen, and the waiter then posts a request that is already cancelled. The first request is always the held one.
        _llama.RequestsTo(TranslationTestModels.GEMMA_HOST)[0].GetProperty("messages")[0].GetProperty("content").GetString().ShouldBe("One");
    }

    [Test]
    public async Task CallAsync_WhenSlotWaited_ShouldIncludeWaitInLatencyAndReportSlotWait()
    {
        _llama.Hold(TranslationTestModels.GEMMA_HOST);
        var first = Caller.CallAsync(TranslationTestModels.GEMMA, Request("One", "en", "th", TranslationContext.None), CancellationToken.None);
        await Arrived(TranslationTestModels.GEMMA_HOST);
        var second = Caller.CallAsync(TranslationTestModels.GEMMA, Request("Two", "en", "th", TranslationContext.None), CancellationToken.None);

        Clock.Advance(TimeSpan.FromMilliseconds(1000));
        _llama.Release(TranslationTestModels.GEMMA_HOST);
        var firstResult = await Finished(first);
        var secondResult = await Finished(second);

        firstResult.SlotWaitMs.ShouldBe(0);
        (secondResult.Outcome, secondResult.SlotWaitMs, secondResult.LatencyMs).ShouldBe((TranslationOutcome.Translated, 1000, 1000));
    }

    [Test]
    public async Task CallAsync_WhenServerDown_ShouldReturnUnreachable()
    {
        _llama.Down(TranslationTestModels.HY_HOST);

        var result = await Caller.CallAsync(TranslationTestModels.HY, Request("Hello", "en", "th", TranslationContext.None), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((TranslationOutcome.Unreachable, null));
    }

    [Test]
    public async Task CallAsync_WhenAnswered_ShouldReturnTokensFromUsage()
    {
        _llama.Answer(TranslationTestModels.HY_HOST, "  สวัสดี  ", 21, 7);

        var result = await Caller.CallAsync(TranslationTestModels.HY, Request("Hello", "en", "th", TranslationContext.None), CancellationToken.None);

        (result.Outcome, result.Text, result.TokensIn, result.TokensOut).ShouldBe((TranslationOutcome.Translated, "สวัสดี", 21, 7));
    }

    [Test]
    public async Task CallAsync_WhenCalled_ShouldRecordOneMetric()
    {
        _llama.Answer(TranslationTestModels.HY_HOST, "สวัสดี", 21, 7);

        await Caller.CallAsync(TranslationTestModels.HY, Request("Hello", "en", "th", TranslationContext.None, TranslationSource.Try), CancellationToken.None);

        var record = Metrics.RecordsFor(TranslationTestModels.HY).ShouldHaveSingleItem();
        (record.From, record.To, record.Outcome, record.Source, record.TokensIn, record.TokensOut).ShouldBe(("en", "th", TranslationOutcome.Translated, TranslationSource.Try, 21, 7));
    }

    [Test]
    public async Task BusySlots_WhenCallInFlight_ShouldCountIt()
    {
        _llama.Hold(TranslationTestModels.HY_HOST);
        var idle = Caller.BusySlots(TranslationTestModels.HY);
        var call = Caller.CallAsync(TranslationTestModels.HY, Request("Hello", "en", "th", TranslationContext.None), CancellationToken.None);
        await Arrived(TranslationTestModels.HY_HOST);

        var busy = Caller.BusySlots(TranslationTestModels.HY);
        _llama.Release(TranslationTestModels.HY_HOST);
        await Finished(call);

        (idle, busy, Caller.BusySlots(TranslationTestModels.HY)).ShouldBe((0, 1, 0));
    }

    [Test]
    public async Task CallAsync_WhenCallerCancels_ShouldThrow()
    {
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(() => Caller.CallAsync(TranslationTestModels.HY, Request("Hello", "en", "th", TranslationContext.None), cancelled.Token));
    }

    private static TranslationRequest Request(string text, string from, string to, TranslationContext context, TranslationSource source = TranslationSource.Live)
        => new(text, from, to, context, source);

    private async Task Arrived(string host)
    {
        var arrived = _llama.WhenHeld(host);
        (await Task.WhenAny(arrived, Task.Delay(_bound))).ShouldBeSameAs(arrived);
    }

    private static async Task<ModelCallResult> Finished(Task<ModelCallResult> call)
    {
        (await Task.WhenAny(call, Task.Delay(_bound))).ShouldBeSameAs(call);
        return await call;
    }
}
