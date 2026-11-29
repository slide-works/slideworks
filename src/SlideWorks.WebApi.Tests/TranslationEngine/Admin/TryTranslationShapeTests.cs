using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Admin;

// SW-943 K9: the wire shape of Try it's answer against admin-translations-try.json, from the real service over the fakes.
[TestFixture]
public class TryTranslationShapeTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeTranslationMetrics.AddTo(services);
        FakeModelCaller.AddTo(services);
        FakeTranslator.AddTo(services);
    };

    [Test]
    public async Task Try_WhenAdmin_ShouldMatchTryShape()
    {
        var translator = Factory.Services.GetRequiredService<FakeTranslator>();
        translator.Set(new TranslationResult(TranslationOutcome.Translated, "สวัสดี", TranslationTestModels.HY, RouteKind.FallbackToDefault, 812, 64, 31, false, 35, "en"));
        using var ada = ClientFor(TestUser.Ada);

        var response = await ada.PostAsJsonAsync("/api/admin/translations/try", new { text = "Hello", from = "en", to = "th" });

        response.EnsureSuccessStatusCode();
        var json = await response.Content.ReadAsStringAsync();
        using var document = JsonDocument.Parse(json);
        Should.NotThrow(() => JsonShape.AssertMatches(document.RootElement, "admin-translations-try.json", ScreenShapes.AdminTranslationsTry));
    }
}
