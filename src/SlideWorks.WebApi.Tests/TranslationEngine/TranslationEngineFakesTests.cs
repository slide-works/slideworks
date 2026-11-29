using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The engine's test fakes (SW-943), each swapped in through ConfigureTestServices with its AddTo: the app resolves the
// fake for its interface.
[TestFixture]
public class TranslationEngineFakesTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeModelCaller.AddTo(services);
        FakeEngineSettings.AddTo(services);
        FakeModelHealth.AddTo(services);
        FakeTranslationMetrics.AddTo(services);
        FakeTranslator.AddTo(services);
        FakeLanguageDetector.AddTo(services);
    };

    [Test]
    public void FakeModelCaller_WhenSwappedIn_ShouldBeResolved()
    {
        Factory.Services.GetRequiredService<IModelCaller>().ShouldBeSameAs(Factory.Services.GetRequiredService<FakeModelCaller>());
    }

    [Test]
    public void FakeEngineSettings_WhenSwappedIn_ShouldBeResolved()
    {
        Factory.Services.GetRequiredService<IEngineSettings>().ShouldBeSameAs(Factory.Services.GetRequiredService<FakeEngineSettings>());
    }

    [Test]
    public void FakeModelHealth_WhenSwappedIn_ShouldBeResolved()
    {
        Factory.Services.GetRequiredService<IModelHealth>().ShouldBeSameAs(Factory.Services.GetRequiredService<FakeModelHealth>());
    }

    [Test]
    public void FakeTranslationMetrics_WhenSwappedIn_ShouldBeResolved()
    {
        Factory.Services.GetRequiredService<ITranslationMetrics>().ShouldBeSameAs(Factory.Services.GetRequiredService<FakeTranslationMetrics>());
    }

    [Test]
    public void FakeTranslator_WhenSwappedIn_ShouldBeResolved()
    {
        Factory.Services.GetRequiredService<ITranslator>().ShouldBeSameAs(Factory.Services.GetRequiredService<FakeTranslator>());
    }

    [Test]
    public void FakeLanguageDetector_WhenSwappedIn_ShouldBeResolved()
    {
        Factory.Services.GetRequiredService<ILanguageDetector>().ShouldBeSameAs(Factory.Services.GetRequiredService<FakeLanguageDetector>());
    }

    // K3: every call is recorded once in metrics, so a test of the engine over this fake still sees one record per call.
    [Test]
    public async Task FakeModelCaller_WhenCalled_ShouldRecordOnceAndEcho()
    {
        var caller = Factory.Services.GetRequiredService<FakeModelCaller>();
        var metrics = Factory.Services.GetRequiredService<FakeTranslationMetrics>();
        var request = new TranslationRequest("Hello", "en", "th", TranslationContext.None, TranslationSource.Live);

        var result = await caller.CallAsync("fake-caller-model", request, CancellationToken.None);

        result.Text.ShouldBe("Hello [th]");
        caller.Calls.ShouldHaveSingleItem().ShouldBe(("fake-caller-model", request));
        metrics.RecordsFor("fake-caller-model").ShouldHaveSingleItem().Outcome.ShouldBe(result.Outcome);
    }
}
