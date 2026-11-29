using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Admin;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Admin;

// SW-943 K9: POST /api/admin/translations/try over the real service, with ITranslator and IModelCaller swapped for T0A's
// fakes. The app is shared by a fixture's tests, so each test resets the fakes first.
[TestFixture]
public class TryTranslationTests : ApiTestFixture
{
    private const string URL = "/api/admin/translations/try";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeTranslationMetrics.AddTo(services);
        FakeModelCaller.AddTo(services);
        FakeTranslator.AddTo(services);
    };

    [SetUp]
    public void ResetFakes()
    {
        Factory.Services.GetRequiredService<FakeTranslator>().Reset();
        Factory.Services.GetRequiredService<FakeModelCaller>().Reset();
    }

    [Test]
    public async Task Try_WhenNoModel_ShouldTranslateAsLiveWithSourceTry()
    {
        var translator = Factory.Services.GetRequiredService<FakeTranslator>();
        translator.Set(new TranslationResult(TranslationOutcome.Translated, "สวัสดี", TranslationTestModels.HY, RouteKind.Default, 120, 7, 3, true, 15, "en"));
        using var ada = ClientFor(TestUser.Ada);

        var response = await ada.PostAsJsonAsync(URL, new { text = "Hello", from = "en", to = "th" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var result = await response.Content.ReadFromJsonAsync<TranslationTryResult>(Json);
        result.ShouldBe(new TranslationTryResult(TranslationOutcome.Translated, "สวัสดี", TranslationTestModels.HY, RouteKind.Default, 120, 7, 3, true, 15));
        var request = translator.Requests.ShouldHaveSingleItem();
        request.Text.ShouldBe("Hello");
        (request.From, request.To, request.Source, request.DetectFrom).ShouldBe(("en", "th", TranslationSource.Try, false));
        request.Context.ShouldBe(TranslationContext.None);
        Factory.Services.GetRequiredService<FakeModelCaller>().Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task Try_WhenModelGiven_ShouldCallThatModelForced()
    {
        var caller = Factory.Services.GetRequiredService<FakeModelCaller>();
        caller.SetResult(TranslationTestModels.GEMMA, new ModelCallResult(TranslationOutcome.Translated, "สวัสดี", 90, 5, 2, false, 0));
        using var ada = ClientFor(TestUser.Ada);

        var response = await ada.PostAsJsonAsync(URL, new { text = "Hello", from = "en", to = "th", modelId = TranslationTestModels.GEMMA });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var result = await response.Content.ReadFromJsonAsync<TranslationTryResult>(Json);
        result.ShouldBe(new TranslationTryResult(TranslationOutcome.Translated, "สวัสดี", TranslationTestModels.GEMMA, RouteKind.Forced, 90, 5, 2, false, 0));
        var (modelId, request) = caller.Calls.ShouldHaveSingleItem();
        modelId.ShouldBe(TranslationTestModels.GEMMA);
        (request.Text, request.From, request.To, request.Source).ShouldBe(("Hello", "en", "th", TranslationSource.Try));
        request.Context.ShouldBe(TranslationContext.None);
        Factory.Services.GetRequiredService<FakeTranslator>().Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task Try_WhenModelGiven_ShouldReportMsWithSlotWaitAndSlotWaitMs()
    {
        var caller = Factory.Services.GetRequiredService<FakeModelCaller>();
        caller.SetResult(TranslationTestModels.HY, new ModelCallResult(TranslationOutcome.Translated, "สวัสดี", 812, 64, 31, true, 35));
        using var ada = ClientFor(TestUser.Ada);

        var response = await ada.PostAsJsonAsync(URL, new { text = "Hello", from = "en", to = "th", modelId = TranslationTestModels.HY });

        var result = await response.Content.ReadFromJsonAsync<TranslationTryResult>(Json);
        result.ShouldNotBeNull();
        (result.Ms, result.SlotWaitMs, result.GlossarySent).ShouldBe((812, 35, true));
    }

    [Test]
    public async Task Try_WhenModelLacksLanguage_ShouldReturnNotSupported200()
    {
        var caller = Factory.Services.GetRequiredService<FakeModelCaller>();
        caller.SetResult(TranslationTestModels.GEMMA, new ModelCallResult(TranslationOutcome.NotSupported, null, 0, 0, 0, false, 0));
        using var ada = ClientFor(TestUser.Ada);

        var response = await ada.PostAsJsonAsync(URL, new { text = "Hello", from = "en", to = "th", modelId = TranslationTestModels.GEMMA });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var result = await response.Content.ReadFromJsonAsync<TranslationTryResult>(Json);
        result.ShouldBe(new TranslationTryResult(TranslationOutcome.NotSupported, null, TranslationTestModels.GEMMA, RouteKind.Forced, 0, 0, 0, false, 0));
    }

    [Test]
    public async Task Try_WhenModelNotConfigured_ShouldReturn400()
    {
        using var ada = ClientFor(TestUser.Ada);

        (await RefusalAsync(ada, new { text = "Hello", from = "en", to = "th", modelId = "no-such-model" })).ShouldBe((HttpStatusCode.BadRequest, "That model isn't in the server config."));
    }

    [Test]
    [TestCase("")]
    [TestCase("   ")]
    public async Task Try_WhenTextEmpty_ShouldReturn400(string text)
    {
        using var ada = ClientFor(TestUser.Ada);

        (await RefusalAsync(ada, new { text, from = "en", to = "th" })).ShouldBe((HttpStatusCode.BadRequest, "Type some text to translate."));
    }

    [Test]
    public async Task Try_WhenTextOver500_ShouldReturn400()
    {
        using var ada = ClientFor(TestUser.Ada);

        (await RefusalAsync(ada, new { text = new string('a', 501), from = "en", to = "th" })).ShouldBe((HttpStatusCode.BadRequest, "Keep it under 500 characters."));
        var accepted = await ada.PostAsJsonAsync(URL, new { text = new string('a', 500), from = "en", to = "th" });
        accepted.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Try_WhenSameLanguage_ShouldReturn400()
    {
        using var ada = ClientFor(TestUser.Ada);

        (await RefusalAsync(ada, new { text = "Hello", from = "en", to = "en" })).ShouldBe((HttpStatusCode.BadRequest, "Pick two different languages."));
    }

    [Test]
    public async Task Try_WhenLanguageUnknown_ShouldReturn400NamingTheCode()
    {
        using var ada = ClientFor(TestUser.Ada);

        (await RefusalAsync(ada, new { text = "Hello", from = "xx", to = "th" })).ShouldBe((HttpStatusCode.BadRequest, "xx isn't a supported language."));
        (await RefusalAsync(ada, new { text = "Hello", from = "en", to = "yy" })).ShouldBe((HttpStatusCode.BadRequest, "yy isn't a supported language."));
    }

    [Test]
    public async Task Try_WhenRefused_ShouldCallNothing()
    {
        using var ada = ClientFor(TestUser.Ada);

        (await RefusalAsync(ada, new { text = "", from = "en", to = "th", modelId = TranslationTestModels.HY })).ShouldBe((HttpStatusCode.BadRequest, "Type some text to translate."));
        (await RefusalAsync(ada, new { text = "Hello", from = "en", to = "th", modelId = "no-such-model" })).ShouldBe((HttpStatusCode.BadRequest, "That model isn't in the server config."));

        Factory.Services.GetRequiredService<FakeTranslator>().Requests.ShouldBeEmpty();
        Factory.Services.GetRequiredService<FakeModelCaller>().Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task Try_WhenNotAdmin_ShouldReturn403()
    {
        using var sam = ClientFor(TestUser.Sam);

        var response = await sam.PostAsJsonAsync(URL, new { text = "Hello", from = "en", to = "th" });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())?.Error.ShouldBe("Admins only");
        Factory.Services.GetRequiredService<FakeTranslator>().Requests.ShouldBeEmpty();
    }

    private static async Task<(HttpStatusCode Status, string? Error)> RefusalAsync(HttpClient client, object body)
    {
        var response = await client.PostAsJsonAsync(URL, body);
        return (response.StatusCode, (await response.Content.ReadFromJsonAsync<ErrorDto>())?.Error);
    }
}
