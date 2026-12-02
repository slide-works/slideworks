using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The engine's translator (SW-943 K2, D20, D21) over the engine fakes for the caller, settings, health, metrics and
// detector, so it is tested alone: which model it calls, what it records, and what it answers.
[TestFixture]
public class TranslatorTests : ApiTestFixture
{
    private const string HY = TranslationTestModels.HY;
    private const string GEMMA = TranslationTestModels.GEMMA;

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeModelCaller.AddTo(services);
        FakeEngineSettings.AddTo(services);
        FakeModelHealth.AddTo(services);
        FakeTranslationMetrics.AddTo(services);
        FakeLanguageDetector.AddTo(services);
    };

    private ITranslator Engine => Factory.Services.GetRequiredService<ITranslator>();
    private FakeModelCaller Caller => Factory.Services.GetRequiredService<FakeModelCaller>();
    private FakeEngineSettings Settings => Factory.Services.GetRequiredService<FakeEngineSettings>();
    private FakeModelHealth Health => Factory.Services.GetRequiredService<FakeModelHealth>();
    private FakeTranslationMetrics Metrics => Factory.Services.GetRequiredService<FakeTranslationMetrics>();
    private FakeLanguageDetector Detector => Factory.Services.GetRequiredService<FakeLanguageDetector>();

    [SetUp]
    public void ResetFakes()
    {
        Caller.Reset();
        Settings.Reset();
        Settings.Set(new EngineSettingsSnapshot(HY, []));
        Health.Reset();
        Metrics.Reset();
        Detector.Reset();
    }

    [Test]
    public async Task TranslateAsync_WhenSameLanguage_ShouldReturnTextWithoutCall()
    {
        var result = await Engine.TranslateAsync(Request("Hello", "en", "en"), CancellationToken.None);

        result.ShouldBe(new TranslationResult(TranslationOutcome.Translated, "Hello", null, RouteKind.None, 0, 0, 0, false, 0, "en"));
        Caller.Calls.ShouldBeEmpty();
        Metrics.Records.ShouldBeEmpty();
        Settings.Reads.ShouldBe(0);
    }

    [Test]
    public async Task TranslateAsync_WhenDefault_ShouldCallDefaultModelAndCarryItsResult()
    {
        Caller.SetResult(HY, new ModelCallResult(TranslationOutcome.Translated, "สวัสดี", 120, 21, 7, true, 15));

        var result = await Engine.TranslateAsync(Request("Hello", "en", "th"), CancellationToken.None);

        result.ShouldBe(new TranslationResult(TranslationOutcome.Translated, "สวัสดี", HY, RouteKind.Default, 120, 21, 7, true, 15, "en"));
        Caller.Calls.ShouldHaveSingleItem().ModelId.ShouldBe(HY);
    }

    [Test]
    public async Task TranslateAsync_WhenOverride_ShouldCallOverrideModel()
    {
        Settings.Set(new EngineSettingsSnapshot(HY, [PairOverrideTo(GEMMA, "en", "th")]));

        var result = await Engine.TranslateAsync(Request("Hello", "th", "en"), CancellationToken.None);

        result.ModelId.ShouldBe(GEMMA);
        result.Via.ShouldBe(RouteKind.Override);
        Caller.Calls.ShouldHaveSingleItem().ModelId.ShouldBe(GEMMA);
    }

    [Test]
    public async Task TranslateAsync_WhenOverrideModelDown_ShouldCallDefault()
    {
        Settings.Set(new EngineSettingsSnapshot(HY, [PairOverrideTo(GEMMA, "en", "th")]));
        Health.Set(GEMMA, new ModelHealthStatus(ModelHealthState.Down, Clock.GetUtcNow()));

        var result = await Engine.TranslateAsync(Request("Hello", "en", "th"), CancellationToken.None);

        result.ModelId.ShouldBe(HY);
        result.Via.ShouldBe(RouteKind.FallbackToDefault);
        Caller.Calls.ShouldHaveSingleItem().ModelId.ShouldBe(HY);
    }

    [Test]
    public async Task TranslateAsync_WhenNoModel_ShouldReturnNotConfiguredWithNullModelAndRecordOnce()
    {
        Settings.Set(new EngineSettingsSnapshot(null, []));

        var result = await Engine.TranslateAsync(Request("Hello", "en", "th"), CancellationToken.None);

        result.ShouldBe(new TranslationResult(TranslationOutcome.NotConfigured, null, null, RouteKind.None, 0, 0, 0, false, 0, "en"));
        Caller.Calls.ShouldBeEmpty();
        var record = Metrics.RecordsFor(null).ShouldHaveSingleItem();
        record.ShouldBe(new TranslationCallRecord(null, "en", "th", TranslationOutcome.NotConfigured, TranslationSource.Live, 0, 0, 0));
    }

    [Test]
    public async Task TranslateAsync_WhenDefaultDown_ShouldReturnUnreachableWithDefaultModelId()
    {
        Health.Set(HY, new ModelHealthStatus(ModelHealthState.Down, Clock.GetUtcNow()));

        var result = await Engine.TranslateAsync(Request("Hello", "en", "th"), CancellationToken.None);

        result.ShouldBe(new TranslationResult(TranslationOutcome.Unreachable, null, HY, RouteKind.None, 0, 0, 0, false, 0, "en"));
        Caller.Calls.ShouldBeEmpty();
        Metrics.Records.ShouldHaveSingleItem().ShouldBe(new TranslationCallRecord(HY, "en", "th", TranslationOutcome.Unreachable, TranslationSource.Live, 0, 0, 0));
    }

    [Test]
    public async Task TranslateAsync_WhenTimedOut_ShouldNotRetryOnAnotherModel()
    {
        Caller.SetResult(HY, new ModelCallResult(TranslationOutcome.TimedOut, null, 4000, 0, 0, false, 0));

        var result = await Engine.TranslateAsync(Request("Hello", "en", "th"), CancellationToken.None);

        result.Outcome.ShouldBe(TranslationOutcome.TimedOut);
        result.Text.ShouldBeNull();
        result.ModelId.ShouldBe(HY);
        result.LatencyMs.ShouldBe(4000);
        Caller.Calls.ShouldHaveSingleItem().ModelId.ShouldBe(HY);
    }

    [Test]
    public async Task TranslateAsync_WhenSettingsChange_ShouldUseThemOnNextCall()
    {
        var first = await Engine.TranslateAsync(Request("Hello", "en", "th"), CancellationToken.None);
        Settings.Set(new EngineSettingsSnapshot(GEMMA, []));
        var second = await Engine.TranslateAsync(Request("Hello", "en", "th"), CancellationToken.None);

        first.ModelId.ShouldBe(HY);
        second.ModelId.ShouldBe(GEMMA);
        Caller.Calls.Select(call => call.ModelId).ShouldBe([HY, GEMMA]);
    }

    [Test]
    public async Task TranslateAsync_WhenDetectFromOn_ShouldTranslateFromTheDetectedLanguage()
    {
        Detector.Set("detect-on text", "th");

        var result = await Engine.TranslateAsync(Request("detect-on text", "en", "ja") with { DetectFrom = true }, CancellationToken.None);

        result.From.ShouldBe("th");
        Detector.Calls.ShouldHaveSingleItem().ShouldBe(("detect-on text", "en"));
        var call = Caller.Calls.ShouldHaveSingleItem();
        (call.Request.From, call.Request.To).ShouldBe(("th", "ja"));
    }

    [Test]
    public async Task TranslateAsync_WhenDetectFromOff_ShouldUseFromAsGivenAndReportIt()
    {
        Detector.Set("detect-off text", "th");

        var result = await Engine.TranslateAsync(Request("detect-off text", "en", "ja"), CancellationToken.None);

        result.From.ShouldBe("en");
        Detector.Calls.ShouldBeEmpty();
        Caller.Calls.ShouldHaveSingleItem().Request.From.ShouldBe("en");
    }

    [Test]
    public async Task TranslateAsync_WhenDetectedIsTargetLanguage_ShouldReturnTextWithoutCall()
    {
        Detector.Set("already english", "en");

        var result = await Engine.TranslateAsync(Request("already english", "th", "en") with { DetectFrom = true }, CancellationToken.None);

        result.ShouldBe(new TranslationResult(TranslationOutcome.Translated, "already english", null, RouteKind.None, 0, 0, 0, false, 0, "en"));
        Caller.Calls.ShouldBeEmpty();
        Metrics.Records.ShouldBeEmpty();
    }

    private static TranslationRequest Request(string text, string from, string to)
        => new(text, from, to, TranslationContext.None, TranslationSource.Live);

    private PairOverride PairOverrideTo(string modelId, string a, string b)
        => new(a, b, modelId, Clock.GetUtcNow(), null);
}
