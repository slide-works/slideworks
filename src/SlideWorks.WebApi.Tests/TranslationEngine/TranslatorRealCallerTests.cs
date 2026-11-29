using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// One real pair across the seam (SW-943): the translator, settings from configuration and the app's own IModelCaller,
// reaching a llama-server stand-in over the translation-models client.
[TestFixture]
public class TranslatorRealCallerTests : ApiTestFixture
{
    private readonly FakeLlamaServer _llama = new();

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _llama,
    };

    [OneTimeTearDown]
    public void DisposeLlama() => _llama.Dispose();

    // Red until E1 (SW-995) lands the real IModelCaller: E1 turns this green. Until then the app's caller is the stub, which
    // answers Unreachable.
    [Test]
    public async Task TranslateAsync_WhenRealCaller_ShouldTranslateThroughFakeServer()
    {
        var translator = Factory.Services.GetRequiredService<ITranslator>();

        var result = await translator.TranslateAsync(
            new TranslationRequest("Put it into the box.", "en", "th", TranslationContext.None, TranslationSource.Live),
            CancellationToken.None);

        result.Outcome.ShouldBe(TranslationOutcome.Translated);
        result.Text.ShouldBe("Put it into the box. [Thai]");
        result.ModelId.ShouldBe(TranslationTestModels.HY);
        _llama.RequestsTo(TranslationTestModels.HY_HOST).ShouldHaveSingleItem();
    }
}
