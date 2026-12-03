using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Admin;

// SW-943 K9: GET /api/admin/translations answers the view built from the configured models, the admin's settings, live
// health and metrics. The engine seams are T0A's fakes; the models come from test config.
[TestFixture]
public class AdminTranslationViewTests : ApiTestFixture
{
    private const string URL = "/api/admin/translations";

    protected override TestUser SignedInAs => TestUser.Ada;

    private const string KEY = "sk-or-v1-view-test-key-7f3a";

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config()) { [OpenRouterSettings.CONFIG_KEY] = KEY };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeEngineSettings.AddTo(services);
        FakeModelHealth.AddTo(services);
        FakeTranslationMetrics.AddTo(services);
        FakeModelCaller.AddTo(services);
    };

    private FakeEngineSettings Settings => Factory.Services.GetRequiredService<FakeEngineSettings>();

    private FakeModelHealth Health => Factory.Services.GetRequiredService<FakeModelHealth>();

    private FakeTranslationMetrics Metrics => Factory.Services.GetRequiredService<FakeTranslationMetrics>();

    private readonly List<string> _seeded = [];

    private HostedModelRowSeed Seed => new(Factory.Services);

    [TearDown]
    public async Task RemoveSeededModels()
    {
        foreach (var id in _seeded)
        {
            await Seed.RemoveAsync(id);
        }
        _seeded.Clear();
    }

    [SetUp]
    public void ResetSeams()
    {
        Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, []));
        Health.Reset();
        Metrics.Reset();
    }

    [Test]
    public async Task Get_WhenModelsConfigured_ShouldListCardsInConfigOrder()
    {
        var view = await GetAsync();

        view.GetProperty("models").EnumerateArray().Select(card => card.GetProperty("id").GetString())
            .ShouldBe([TranslationTestModels.HY, TranslationTestModels.GEMMA]);
        var hy = view.GetProperty("models")[0];
        hy.GetProperty("displayName").GetString().ShouldBe("Hy-MT2 1.8B");
        hy.GetProperty("adapter").GetString().ShouldBe("hyMt2");
        hy.GetProperty("timeoutMs").GetInt32().ShouldBe(4000);
        hy.GetProperty("slots").GetInt32().ShouldBe(2);
        hy.GetProperty("endpoint").GetString().ShouldBe($"http://{TranslationTestModels.HY_HOST}");
        view.GetProperty("models")[1].GetProperty("timeoutMs").GetInt32().ShouldBe(6000);
        view.GetProperty("defaultModelId").GetString().ShouldBe(TranslationTestModels.HY);
    }

    [Test]
    public async Task Get_WhenHyMt2_ShouldMarkGlossaryTrue()
    {
        var view = await GetAsync();

        view.GetProperty("models")[0].GetProperty("glossary").GetBoolean().ShouldBeTrue();
        view.GetProperty("models")[1].GetProperty("glossary").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Get_WhenNoCheckYet_ShouldLabelNotCheckedYet()
    {
        var view = await GetAsync();

        view.GetProperty("models")[0].GetProperty("health").GetString().ShouldBe("unknown");
        view.GetProperty("models")[0].GetProperty("healthLabel").GetString().ShouldBe("Not checked yet");
    }

    [Test]
    public async Task Get_WhenModelUp_ShouldLabelReachable()
    {
        Health.Set(TranslationTestModels.HY, new ModelHealthStatus(ModelHealthState.Up, null));

        var view = await GetAsync();

        view.GetProperty("models")[0].GetProperty("healthLabel").GetString().ShouldBe("Reachable");
    }

    [Test]
    public async Task Get_WhenModelDownFiveMinutes_ShouldLabelUnreachableFor5Min()
    {
        Health.Set(TranslationTestModels.GEMMA, new ModelHealthStatus(ModelHealthState.Down, Clock.GetUtcNow()));
        Clock.Advance(TimeSpan.FromMinutes(5) + TimeSpan.FromSeconds(59));

        var view = await GetAsync();

        var card = view.GetProperty("models")[1];
        card.GetProperty("health").GetString().ShouldBe("down");
        card.GetProperty("healthLabel").GetString().ShouldBe("Unreachable for 5 min");
    }

    [Test]
    public async Task Get_WhenModelDownUnderAMinute_ShouldLabelUnreachableFor1Min()
    {
        Health.Set(TranslationTestModels.GEMMA, new ModelHealthStatus(ModelHealthState.Down, Clock.GetUtcNow()));
        Clock.Advance(TimeSpan.FromSeconds(20));

        var view = await GetAsync();

        view.GetProperty("models")[1].GetProperty("healthLabel").GetString().ShouldBe("Unreachable for 1 min");
    }

    [Test]
    public async Task Get_WhenDefaultLacksLanguage_ShouldListItInDefaultMissing()
    {
        var view = await GetAsync();

        var missing = view.GetProperty("defaultMissing").EnumerateArray().Select(code => code.GetString()!).ToList();
        missing.ShouldContain("zh-Hans");
        missing.ShouldNotContain("en");
        missing.ShouldNotContain("th");
        missing.Count.ShouldBe(LanguageCatalogue.All.Count - 3);
    }

    [Test]
    public async Task Get_WhenNoDefault_ShouldListEveryCodeInDefaultMissing()
    {
        Settings.Set(new EngineSettingsSnapshot(null, []));

        var view = await GetAsync();

        view.GetProperty("defaultMissing").GetArrayLength().ShouldBe(LanguageCatalogue.All.Count);
        view.TryGetProperty("defaultModelId", out var none).ShouldBeTrue();
        none.ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Get_WhenOverrideModelRemoved_ShouldFlagNotConfiguredAndUseDefault()
    {
        Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [Override("en", "th", "gone-model")]));

        var view = await GetAsync();

        var row = view.GetProperty("pairs").EnumerateArray().Single();
        row.GetProperty("modelConfigured").GetBoolean().ShouldBeFalse();
        row.GetProperty("modelSupportsPair").GetBoolean().ShouldBeFalse();
        row.GetProperty("effectiveModelId").GetString().ShouldBe(TranslationTestModels.HY);
        row.GetProperty("effectiveKind").GetString().ShouldBe("fallbackToDefault");
    }

    [Test]
    public async Task Get_WhenOverrideEqualsDefault_ShouldMarkSameAsDefault()
    {
        Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [Override("en", "th", TranslationTestModels.HY), Override("ja", "th", TranslationTestModels.GEMMA)]));

        var rows = (await GetAsync()).GetProperty("pairs").EnumerateArray().ToList();

        rows[0].GetProperty("sameAsDefault").GetBoolean().ShouldBeTrue();
        rows[0].GetProperty("effectiveKind").GetString().ShouldBe("override");
        rows[1].GetProperty("sameAsDefault").GetBoolean().ShouldBeFalse();
        rows[1].GetProperty("modelUp").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenOverrideModelDown_ShouldFlagDownAndFallBack()
    {
        Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [Override("en", "th", TranslationTestModels.GEMMA)]));
        Health.Set(TranslationTestModels.GEMMA, new ModelHealthStatus(ModelHealthState.Down, Clock.GetUtcNow()));

        var row = (await GetAsync()).GetProperty("pairs").EnumerateArray().Single();

        row.GetProperty("modelUp").GetBoolean().ShouldBeFalse();
        row.GetProperty("modelSupportsPair").GetBoolean().ShouldBeTrue();
        row.GetProperty("effectiveModelId").GetString().ShouldBe(TranslationTestModels.HY);
        row.GetProperty("effectiveKind").GetString().ShouldBe("fallbackToDefault");
    }

    [Test]
    public async Task Get_WhenOverrideChanged_ShouldShowAgoLabelAndChangerName()
    {
        using var warm = await Client.GetAsync("/api/me");
        var ada = (await Accounts().ListAsync()).Single(user => user.Email == TestUser.Ada.Email);
        Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [Override("en", "th", TranslationTestModels.GEMMA, ada.Id, Clock.GetUtcNow() - TimeSpan.FromMinutes(2))]));

        var row = (await GetAsync()).GetProperty("pairs").EnumerateArray().Single();

        row.GetProperty("changedLabel").GetString().ShouldBe("2 min ago");
        row.GetProperty("changedBy").GetString().ShouldBe("Ada Brooks");
    }

    [Test]
    public async Task Get_WhenChangerUnknown_ShouldShowNullChangedBy()
    {
        Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [Override("en", "th", TranslationTestModels.GEMMA, Guid.NewGuid(), Clock.GetUtcNow())]));

        var row = (await GetAsync()).GetProperty("pairs").EnumerateArray().Single();

        row.GetProperty("changedBy").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Get_WhenCalled_ShouldReturnOneRouteCellPerUnorderedPair()
    {
        var routes = (await GetAsync()).GetProperty("routes").EnumerateArray().ToList();

        var n = LanguageCatalogue.All.Count;
        routes.Count.ShouldBe(n * (n - 1) / 2);
        routes.Select(cell => (cell.GetProperty("a").GetString()!, cell.GetProperty("b").GetString()!)).Distinct().Count().ShouldBe(routes.Count);
        routes.ShouldAllBe(cell => string.CompareOrdinal(cell.GetProperty("a").GetString(), cell.GetProperty("b").GetString()) < 0);
        var enTh = routes.Single(cell => cell.GetProperty("a").GetString() == "en" && cell.GetProperty("b").GetString() == "th");
        enTh.GetProperty("modelId").GetString().ShouldBe(TranslationTestModels.HY);
        enTh.GetProperty("kind").GetString().ShouldBe("default");
        var uncovered = routes.Single(cell => cell.GetProperty("a").GetString() == "en" && cell.GetProperty("b").GetString() == "zh-Hans");
        uncovered.GetProperty("kind").GetString().ShouldBe("none");
        uncovered.GetProperty("reason").GetString().ShouldBe("noModel");
    }

    [Test]
    public async Task Get_WhenDefaultDown_ShouldMarkRoutesNoneWithModelDown()
    {
        Health.Set(TranslationTestModels.HY, new ModelHealthStatus(ModelHealthState.Down, Clock.GetUtcNow()));

        var routes = (await GetAsync()).GetProperty("routes").EnumerateArray().ToList();

        var enTh = routes.Single(cell => cell.GetProperty("a").GetString() == "en" && cell.GetProperty("b").GetString() == "th");
        enTh.GetProperty("kind").GetString().ShouldBe("none");
        enTh.GetProperty("reason").GetString().ShouldBe("modelDown");
        enTh.GetProperty("modelId").GetString().ShouldBe(TranslationTestModels.HY);
    }

    [Test]
    public async Task Get_WhenCallsInLastHour_ShouldShowP50P95AndCalls()
    {
        Metrics.SetLastHour(TranslationTestModels.HY, new ModelWindow(412, 740, 1310));

        var view = await GetAsync();

        var hy = view.GetProperty("models")[0];
        hy.GetProperty("calls").GetInt32().ShouldBe(412);
        hy.GetProperty("p50Ms").GetInt32().ShouldBe(740);
        hy.GetProperty("p95Ms").GetInt32().ShouldBe(1310);
        var gemma = view.GetProperty("models")[1];
        gemma.GetProperty("calls").GetInt32().ShouldBe(0);
        gemma.GetProperty("p50Ms").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Get_WhenSlotsBusy_ShouldShowBusyOfSlots()
    {
        var caller = Factory.Services.GetRequiredService<FakeModelCaller>();
        caller.SetBusySlots(TranslationTestModels.HY, 1);

        var view = await GetAsync();

        view.GetProperty("models")[0].GetProperty("slotsBusy").GetInt32().ShouldBe(1);
        caller.Reset();
    }

    [Test]
    public async Task Get_WhenAHostedModelExists_ShouldListItsOpenRouterEntry()
    {
        await AddModelAsync("or-view-entry", "acme/entry-model", denyDataCollection: true, reasoningOff: false);
        Health.Set("or-view-entry", new ModelHealthStatus(ModelHealthState.Down, Clock.GetUtcNow(), ModelDownCause.KeyRefused));
        Clock.Advance(TimeSpan.FromMinutes(3));

        var view = await GetAsync();

        var card = view.GetProperty("models").EnumerateArray().Single(card => card.GetProperty("id").GetString() == "or-view-entry");
        card.GetProperty("adapter").GetString().ShouldBe("openRouter");
        card.GetProperty("healthLabel").GetString().ShouldBe("OpenRouter refused the key for 3 min");
        var entry = view.GetProperty("openRouterModels").EnumerateArray().Single(entry => entry.GetProperty("id").GetString() == "or-view-entry");
        entry.GetProperty("remoteModel").GetString().ShouldBe("acme/entry-model");
        entry.GetProperty("denyDataCollection").GetBoolean().ShouldBeTrue();
        entry.GetProperty("reasoningOff").GetBoolean().ShouldBeFalse();
        entry.GetProperty("healthHint").GetString().ShouldBe($"Check {OpenRouterSettings.ENV_NAME} on the server.");
        entry.GetProperty("addedLabel").GetString().ShouldBe("3 min ago");
        entry.GetProperty("addedBy").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Get_WhenKeyAnsweredWithLimit_ShouldWordCreditLeft()
    {
        await AddModelAsync("or-view-credit", "acme/credit-model");
        Health.SetOpenRouterKey(new OpenRouterKeyCheck(true, 8.42m));

        (await EntryAsync("or-view-credit")).GetProperty("creditLeft").GetString().ShouldBe("$8.42");
    }

    [Test]
    public async Task Get_WhenKeyAnsweredWithZeroLeft_ShouldWordCreditAsZeroDollars()
    {
        await AddModelAsync("or-view-zero", "acme/zero-model");
        Health.SetOpenRouterKey(new OpenRouterKeyCheck(true, 0m));

        (await EntryAsync("or-view-zero")).GetProperty("creditLeft").GetString().ShouldBe("$0.00");
    }

    [Test]
    public async Task Get_WhenKeyHasNoLimit_ShouldSayNoLimit()
    {
        await AddModelAsync("or-view-nolimit", "acme/nolimit-model");
        Health.SetOpenRouterKey(new OpenRouterKeyCheck(true, null));

        (await EntryAsync("or-view-nolimit")).GetProperty("creditLeft").GetString().ShouldBe("No limit");
    }

    [Test]
    public async Task Get_WhenKeyNotAnswered_ShouldLeaveCreditNull()
    {
        await AddModelAsync("or-view-unanswered", "acme/unanswered-model");

        (await EntryAsync("or-view-unanswered")).GetProperty("creditLeft").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Get_WhenOpenRouterModelDownUnreachable_ShouldLeaveHintNull()
    {
        await AddModelAsync("or-view-unreachable", "acme/unreachable-model");
        Health.Set("or-view-unreachable", new ModelHealthStatus(ModelHealthState.Down, Clock.GetUtcNow()));

        (await EntryAsync("or-view-unreachable")).GetProperty("healthHint").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Get_WhenAPairNamesARemovedModel_ShouldListItsName()
    {
        await AddModelAsync("or-view-removed", "acme/removed-model", displayName: "Removed model");
        await Seed.RemoveAsync("or-view-removed");
        Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [Override("en", "th", "or-view-removed"), Override("en", "ja", "or-view-removed")]));

        var removed = (await GetAsync()).GetProperty("removedModels").EnumerateArray().ToList();

        removed.Count.ShouldBe(1);
        removed[0].GetProperty("id").GetString().ShouldBe("or-view-removed");
        removed[0].GetProperty("displayName").GetString().ShouldBe("Removed model");
    }

    [Test]
    public async Task Get_WhenNoPairNamesARemovedModel_ShouldNotListIt()
    {
        await AddModelAsync("or-view-unused", "acme/unused-model");
        await Seed.RemoveAsync("or-view-unused");
        Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [Override("en", "vi", "typhoon-translate-4b")]));

        var view = await GetAsync();

        view.GetProperty("removedModels").GetArrayLength().ShouldBe(0);
        view.GetProperty("openRouterModels").EnumerateArray().Select(entry => entry.GetProperty("id").GetString()).ShouldNotContain("or-view-unused");
    }

    [Test]
    public async Task Get_WhenNoOpenRouterModel_ShouldHaveEmptyArraysNotNulls()
    {
        var view = await GetAsync();

        view.GetProperty("openRouterModels").ValueKind.ShouldBe(JsonValueKind.Array);
        view.GetProperty("openRouterModels").GetArrayLength().ShouldBe(0);
        view.GetProperty("removedModels").ValueKind.ShouldBe(JsonValueKind.Array);
        view.GetProperty("removedModels").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Get_WhenKeyIsSet_ShouldNeverContainTheKey()
    {
        await AddModelAsync("or-view-secret", "acme/secret-model");
        Health.SetOpenRouterKey(new OpenRouterKeyCheck(true, 1m));

        var body = await Client.GetStringAsync(URL);

        body.ShouldNotContain(KEY);
        JsonDocument.Parse(body).RootElement.GetProperty("openRouterKeySet").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Get_WhenAHostedModelExists_ShouldMarkGlossarySent()
    {
        await AddModelAsync("or-view-glossary", "acme/glossary-model");

        var view = await GetAsync();

        view.GetProperty("models").EnumerateArray().Single(card => card.GetProperty("id").GetString() == "or-view-glossary")
            .GetProperty("glossary").GetBoolean().ShouldBeTrue();
    }

    private async Task AddModelAsync(string id, string remoteModel, string? displayName = null, bool denyDataCollection = true, bool reasoningOff = true)
    {
        await Seed.AddAsync(id, remoteModel, displayName, denyDataCollection: denyDataCollection, reasoningOff: reasoningOff, createdAt: Clock.GetUtcNow());
        _seeded.Add(id);
    }

    private async Task<JsonElement> EntryAsync(string id)
        => (await GetAsync()).GetProperty("openRouterModels").EnumerateArray().Single(entry => entry.GetProperty("id").GetString() == id);

    private async Task<JsonElement> GetAsync() => await Client.GetFromJsonAsync<JsonElement>(URL);

    private IUserAccounts Accounts() => Factory.Services.CreateScope().ServiceProvider.GetRequiredService<IUserAccounts>();

    private PairOverride Override(string a, string b, string modelId, Guid? by = null, DateTimeOffset? at = null)
        => new(a, b, modelId, at ?? Clock.GetUtcNow(), by);
}

// A server without Translation__OpenRouter__ApiKey: the view says the key isn't set (SW-1261 C5).
[TestFixture]
public class AdminTranslationViewNoKeyTests : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    [Test]
    public async Task Get_WhenNoKey_ShouldSayKeyNotSet()
    {
        var view = await Client.GetFromJsonAsync<JsonElement>("/api/admin/translations");

        view.GetProperty("openRouterKeySet").GetBoolean().ShouldBeFalse();
    }
}

// The one real pair across the seam: the view over the real IEngineSettings, not the fake. A1 turns this green.
[TestFixture]
public class AdminTranslationViewRealSettingsTests : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    // Red until A1 lands: the stub settings only echo Translation:DefaultModel, so a default stored through the admin
    // API is not shown. A1 turns this green.
    [Test]
    public async Task Get_WhenRealSettings_ShouldShowStoredDefault()
    {
        using var put = await Client.PutAsJsonAsync("/api/admin/translations/default", new { modelId = TranslationTestModels.GEMMA });
        put.EnsureSuccessStatusCode();

        var view = await Client.GetFromJsonAsync<JsonElement>("/api/admin/translations");

        view.GetProperty("defaultModelId").GetString().ShouldBe(TranslationTestModels.GEMMA);
    }
}
