using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// Every refusal of adding or removing an OpenRouter model (SW-1261 C4 checks 1 to 12 and R1), as Ada with the key set. Each
// asserts the exact text, that no row was written, and that the refusals before check 11 never asked OpenRouter.
[TestFixture]
public class HostedModelRefusalTests : TranslationSettingsFixture
{
    private const string LISTED = "google/gemini-2.5-flash-lite";

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test";
            return config;
        }
    }

    private FakeOpenRouter OpenRouter => Factory.Services.GetRequiredService<FakeOpenRouter>();

    [SetUp]
    public void ResetOpenRouter() => OpenRouter.Reset();

    [Test]
    public async Task Add_WhenModelBlank_ShouldRefuse()
    {
        (await RefusedAsync(Body(remoteModel: "   "))).ShouldBe("Type the OpenRouter model, such as google/gemini-2.5-flash-lite.");
    }

    [Test]
    public async Task Add_WhenModelOver200Characters_ShouldRefuseBeforeAskingOpenRouter()
    {
        var model = "a/" + new string('b', 199);
        model.Length.ShouldBe(201);
        OpenRouter.Models(model);

        (await RefusedAsync(Body(remoteModel: model))).ShouldBe("That model name is too long. OpenRouter model names are at most 200 characters.");
    }

    [TestCase("gemini")]
    [TestCase("Google/Gemini")]
    [TestCase("  Google/gemini-2.5-flash-lite  ")]
    [TestCase("google/")]
    [TestCase("/gemini")]
    [TestCase("a/b/c")]
    public async Task Add_WhenModelNotOwnerSlashName_ShouldRefuse(string model)
    {
        (await RefusedAsync(Body(remoteModel: model))).ShouldBe("That isn't an OpenRouter model name. Copy it from the model's page, such as google/gemini-2.5-flash-lite.");
    }

    [Test]
    public async Task Add_WhenModelHasFreeSuffix_ShouldPassThePattern()
    {
        const string model = "meta-llama/llama-3.3-70b-instruct:free";
        OpenRouter.Models(model);

        using var response = await PostAsync(Body(remoteModel: model));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Add_WhenNameBlank_ShouldRefuse()
    {
        (await RefusedAsync(Body(displayName: "  "))).ShouldBe("Give the model a name for this page.");
    }

    [Test]
    public async Task Add_WhenNameTooLong_ShouldRefuse()
    {
        (await RefusedAsync(Body(displayName: new string('n', 61)))).ShouldBe("Keep the name to 60 characters or fewer.");
    }

    [Test]
    public async Task Add_WhenUnknownLanguage_ShouldRefuse()
    {
        (await RefusedAsync(Body(languages: ["en", "xx", "th"]))).ShouldBe("xx isn't a supported language.");
    }

    [Test]
    public async Task Add_WhenOneLanguage_ShouldRefuse()
    {
        (await RefusedAsync(Body(languages: ["th", "th"]))).ShouldBe("Pick at least two languages for this model.");
    }

    [TestCase(99)]
    [TestCase(60001)]
    [TestCase(null)]
    public async Task Add_WhenTimeoutOutOfRange_ShouldRefuse(int? timeoutMs)
    {
        (await RefusedAsync(Body(timeoutMs: timeoutMs))).ShouldBe("Set the timeout to between 100 and 60000 ms.");
    }

    [TestCase(0)]
    [TestCase(33)]
    [TestCase(null)]
    public async Task Add_WhenParallelOutOfRange_ShouldRefuse(int? parallel)
    {
        (await RefusedAsync(Body(parallel: parallel))).ShouldBe("Set calls at once to between 1 and 32.");
    }

    [Test]
    public async Task Add_WhenSeveralThingsAreWrong_ShouldNameTheFirstInOrder()
    {
        var everything = Body(remoteModel: "", displayName: "", languages: ["xx"], timeoutMs: 1, parallel: 0);
        (await RefusedAsync(everything)).ShouldBe("Type the OpenRouter model, such as google/gemini-2.5-flash-lite.");

        (await RefusedAsync(Body(displayName: "", languages: ["xx"], timeoutMs: 1, parallel: 0))).ShouldBe("Give the model a name for this page.");
        (await RefusedAsync(Body(languages: ["xx"], timeoutMs: 1, parallel: 0))).ShouldBe("xx isn't a supported language.");
        (await RefusedAsync(Body(timeoutMs: 1, parallel: 0))).ShouldBe("Set the timeout to between 100 and 60000 ms.");
        (await RefusedAsync(Body(parallel: 0))).ShouldBe("Set calls at once to between 1 and 32.");
    }

    [Test]
    public async Task Remove_WhenConfigModel_ShouldRefuse()
    {
        var rows = await RowCountAsync();
        using var response = await Client.DeleteAsync($"{BASE}/models/{TranslationTestModels.HY}");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(response)).ShouldBe("That model is in the server config. Remove it there.");
        (await RowCountAsync()).ShouldBe(rows);
    }

    private async Task<string?> RefusedAsync(object body)
    {
        OpenRouter.Reset();
        var rows = await RowCountAsync();
        using var response = await PostAsync(body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await RowCountAsync()).ShouldBe(rows);
        OpenRouter.Requests.ShouldNotContain(request => request.Path.EndsWith("/models"));
        return await ErrorAsync(response);
    }

    private Task<HttpResponseMessage> PostAsync(object body) => Client.PostAsJsonAsync($"{BASE}/models", body);

    private static object Body(
        string remoteModel = LISTED,
        string displayName = "Gemini",
        string[]? languages = null,
        int? timeoutMs = 3000,
        int? parallel = 8)
        => new
        {
            remoteModel,
            displayName,
            languages = languages ?? ["en", "th"],
            timeoutMs,
            parallel,
            denyDataCollection = true,
            reasoningOff = true,
        };

    private async Task<int> RowCountAsync()
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().TranslationHostedModels.CountAsync();
    }
}

// With no key the add form refuses and names the setting (SW-1261 C4 check 1), before it looks at anything else.
[TestFixture]
public class HostedModelNoKeyTests : TranslationSettingsFixture
{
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
