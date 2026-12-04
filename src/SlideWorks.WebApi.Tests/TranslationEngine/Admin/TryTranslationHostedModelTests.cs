using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Admin;

// POST /api/admin/translations/try forced to an OpenRouter model, over the real caller and FakeOpenRouter (SW-1261 C6).
[TestFixture]
public class TryTranslationHostedModelTests : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config())
    {
        ["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test",
    };

    [Test]
    public async Task TryTranslation_WhenForcedToAHostedModel_ShouldTranslateThroughOpenRouter()
    {
        var view = await HostedModelSeed.AddAsync(Client, "openai/gpt-4.1-nano", "Nano try", ["en", "th"]);
        var id = view.GetProperty("models").EnumerateArray().Single(m => m.GetProperty("displayName").GetString() == "Nano try").GetProperty("id").GetString()!;

        using var response = await Client.PostAsJsonAsync("/api/admin/translations/try", new { text = "Put it into the box.", from = "en", to = "th", modelId = id });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var result = await response.Content.ReadFromJsonAsync<JsonElement>();
        (result.GetProperty("outcome").GetString(), result.GetProperty("text").GetString(), result.GetProperty("modelId").GetString(), result.GetProperty("via").GetString())
            .ShouldBe(("translated", "Put it into the box. [Thai]", id, "forced"));
        var chat = Factory.Services.GetRequiredService<FakeOpenRouter>().Requests.Single(r => r.Path == "/api/v1/chat/completions");
        chat.Authorization.ShouldBe("Bearer sk-or-v1-test");
        await HostedModelSeed.RemoveAsync(Client, id);
    }
}
