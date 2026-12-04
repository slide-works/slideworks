using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// Adding and removing an OpenRouter model through the admin routes (SW-1261 C4, the happy path), as Ada. Each test names a
// remote model of its own from FakeOpenRouter's default list, because the fixture shares one database.
[TestFixture]
public class HostedModelRouteTests : TranslationSettingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test";
            return config;
        }
    }

    [Test]
    public async Task Add_WhenValid_ShouldStoreARowAndListTheModel()
    {
        var view = await HostedModelSeed.AddAsync(Client, "google/gemini-2.5-flash-lite", "  Gemini  ", ["ko", "en", "th", "en"], 4000, 5, false, true);

        var card = view.GetProperty("models").EnumerateArray().Single(model => model.GetProperty("id").GetString() == "or-gemini-2.5-flash-lite");
        card.GetProperty("adapter").GetString().ShouldBe("openRouter");
        card.GetProperty("displayName").GetString().ShouldBe("Gemini");
        var row = await RowAsync("or-gemini-2.5-flash-lite");
        row.RemoteModel.ShouldBe("google/gemini-2.5-flash-lite");
        row.DisplayName.ShouldBe("Gemini");
        JsonSerializer.Deserialize<string[]>(row.LanguagesJson).ShouldBe(["en", "th", "ko"]);
        row.TimeoutMs.ShouldBe(4000);
        row.Parallel.ShouldBe(5);
        row.DenyDataCollection.ShouldBeFalse();
        row.ReasoningOff.ShouldBeTrue();
        row.RemovedAt.ShouldBeNull();
        row.CreatedByUserId.ShouldBe(await AdaIdAsync());
    }

    [Test]
    public async Task Add_WhenValid_ShouldRouteAPairToItThroughTheView()
    {
        await HostedModelSeed.AddAsync(Client, "anthropic/claude-haiku-5.5", "Haiku", ["en", "th", "ja"]);

        (await PostPairAsync("ja", "th", "or-claude-haiku-5.5")).StatusCode.ShouldBe(HttpStatusCode.OK);

        using var response = await Client.GetAsync(BASE);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        var pair = view.GetProperty("pairs").EnumerateArray().Single(row => row.GetProperty("a").GetString() == "ja" && row.GetProperty("b").GetString() == "th");
        pair.GetProperty("modelId").GetString().ShouldBe("or-claude-haiku-5.5");
        pair.GetProperty("modelConfigured").GetBoolean().ShouldBeTrue();
        pair.GetProperty("modelSupportsPair").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Remove_WhenLive_ShouldSoftDeleteAndDropItFromTheView()
    {
        await HostedModelSeed.AddAsync(Client, "mistralai/mistral-small-3.2-24b-instruct", "Mistral", ["en", "th"]);

        var view = await HostedModelSeed.RemoveAsync(Client, "or-mistral-small-3.2-24b-instruct");

        view.GetProperty("models").EnumerateArray().Select(model => model.GetProperty("id").GetString()).ShouldNotContain("or-mistral-small-3.2-24b-instruct");
        var row = await RowAsync("or-mistral-small-3.2-24b-instruct");
        row.RemovedAt.ShouldNotBeNull();
        row.RemovedByUserId.ShouldBe(await AdaIdAsync());
    }

    [Test]
    public async Task Add_WhenTheSameModelWasRemoved_ShouldTakeTheNextId()
    {
        await HostedModelSeed.AddAsync(Client, "openai/gpt-4.1-nano", "GPT nano", ["en", "th"]);
        await HostedModelSeed.RemoveAsync(Client, "or-gpt-4.1-nano");

        var view = await HostedModelSeed.AddAsync(Client, "openai/gpt-4.1-nano", "GPT nano", ["en", "th"]);

        view.GetProperty("models").EnumerateArray().Select(model => model.GetProperty("id").GetString()).ShouldContain("or-gpt-4.1-nano-2");
        (await RowAsync("or-gpt-4.1-nano")).RemovedAt.ShouldNotBeNull();
        (await RowAsync("or-gpt-4.1-nano-2")).RemovedAt.ShouldBeNull();
    }

    [Test]
    public async Task Remove_WhenAlreadyRemoved_ShouldAnswer404AndKeepTheFirstRemovedAt()
    {
        await HostedModelSeed.AddAsync(Client, "google/gemini-3.1-flash-lite", "Flash", ["en", "th"]);
        await HostedModelSeed.RemoveAsync(Client, "or-gemini-3.1-flash-lite");
        var first = (await RowAsync("or-gemini-3.1-flash-lite")).RemovedAt;
        Clock.Advance(TimeSpan.FromMinutes(5));

        var again = await Client.DeleteAsync($"{BASE}/models/or-gemini-3.1-flash-lite");

        again.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorAsync(again)).ShouldBe("There is no OpenRouter model with that id.");
        (await RowAsync("or-gemini-3.1-flash-lite")).RemovedAt.ShouldBe(first);
    }

    [Test]
    public async Task Add_WhenNotAdmin_ShouldAnswer403()
    {
        using var sam = ClientFor(TestUser.Sam);

        var response = await sam.PostAsJsonAsync($"{BASE}/models", new
        {
            remoteModel = "google/gemini-2.5-flash-lite",
            displayName = "Sam",
            languages = new[] { "en", "th" },
            timeoutMs = 3000,
            parallel = 8,
            denyDataCollection = true,
            reasoningOff = true,
        });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Remove_WhenNotAdmin_ShouldAnswer403()
    {
        using var sam = ClientFor(TestUser.Sam);

        var response = await sam.DeleteAsync($"{BASE}/models/or-anything");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private async Task<TranslationHostedModelRow> RowAsync(string id)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.TranslationHostedModels.AsNoTracking().SingleAsync(row => row.Id == id);
    }
}

// An Id that a config model already uses gets the suffix (SW-1261 C4).
[TestFixture]
public class HostedModelConfigClashTests : TranslationSettingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test";
            config["Translation:Models:2:Id"] = "or-gemini-2.5-flash-lite";
            config["Translation:Models:2:Endpoint"] = "http://llm-clash.test";
            config["Translation:Models:2:Adapter"] = "HyMt2";
            config["Translation:Models:2:Languages:0"] = "en";
            config["Translation:Models:2:Languages:1"] = "th";
            config["Translation:Models:2:TimeoutMs"] = "3000";
            config["Translation:Models:2:Parallel"] = "1";
            return config;
        }
    }

    [Test]
    public async Task Add_WhenAConfigModelUsesTheId_ShouldTakeTheSuffix()
    {
        var view = await HostedModelSeed.AddAsync(Client, "google/gemini-2.5-flash-lite", "Clash", ["en", "th"]);

        view.GetProperty("models").EnumerateArray().Select(model => model.GetProperty("id").GetString())
            .ShouldBe([TranslationTestModels.HY, TranslationTestModels.GEMMA, "or-gemini-2.5-flash-lite", "or-gemini-2.5-flash-lite-2"]);
    }
}
