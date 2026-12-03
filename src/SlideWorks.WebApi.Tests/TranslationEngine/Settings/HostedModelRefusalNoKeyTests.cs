using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// With no key the add form refuses and names the setting (SW-1261 C4 check 1), before it looks at anything else.
[TestFixture]
public class HostedModelRefusalNoKeyTests : TranslationSettingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config["Translation:OpenRouter:ApiKey"] = "";
            return config;
        }
    }

    [Test]
    public async Task Add_WhenNoKey_ShouldRefuseAndNameTheSetting()
    {
        var openRouter = Factory.Services.GetRequiredService<FakeOpenRouter>();

        using var response = await Client.PostAsJsonAsync($"{BASE}/models", new
        {
            remoteModel = "",
            displayName = "",
            languages = Array.Empty<string>(),
            timeoutMs = 1,
            parallel = 0,
            denyDataCollection = true,
            reasoningOff = true,
        });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(response)).ShouldBe("Set Translation__OpenRouter__ApiKey on the server to add OpenRouter models.");
        openRouter.Requests.ShouldBeEmpty();
        using var scope = Factory.Services.CreateScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().TranslationHostedModels.CountAsync()).ShouldBe(0);
    }
}
