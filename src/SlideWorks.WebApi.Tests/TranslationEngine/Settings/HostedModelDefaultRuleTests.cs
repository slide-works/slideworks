using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// "The default is never a removed model" (SW-1261 C4, D15): removing a model and setting the default write the settings row
// first and the model's row second, each with a conditional write, so either order of two racing calls ends valid without
// the lock. Each test names a remote model of its own, because the fixture shares one database, and ends with the default
// back on the config model.
[TestFixture]
[CancelAfter(120000)]
public class HostedModelDefaultRuleTests : TranslationSettingsFixture
{
    private readonly HostedModelReadHook _reads = new();
    private readonly TransactionStartGate _transactions = new();

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test";
            return config;
        }
    }

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        _reads.AddTo(services);
        _transactions.AddTo(services);
    };

    [SetUp]
    public void NewGates()
    {
        _reads.NewGate();
        _transactions.NewGate();
    }

    [TearDown]
    public async Task ReleaseGatesAndRestoreTheDefault()
    {
        _reads.Gate.Release();
        _transactions.Gate.Release();
        (await PutDefaultAsync(TranslationTestModels.HY)).EnsureSuccessStatusCode();
    }

    [Test]
    public async Task Remove_WhenItIsTheDefault_ShouldAnswer409()
    {
        await HostedModelSeed.AddAsync(Client, "google/gemini-2.5-flash-lite", "Gemini", ["en", "th"]);
        (await PutDefaultAsync("or-gemini-2.5-flash-lite")).EnsureSuccessStatusCode();

        var response = await Client.DeleteAsync($"{BASE}/models/or-gemini-2.5-flash-lite");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorAsync(response)).ShouldBe("Gemini is the default model. Pick another default first.");
        (await RowAsync("or-gemini-2.5-flash-lite")).RemovedAt.ShouldBeNull();
    }

    [Test]
    public async Task Remove_WhenSetDefaultCommitsFirst_ShouldAnswer409()
    {
        await HostedModelSeed.AddAsync(Client, "openai/gpt-4.1-nano", "Nano", ["en", "th"]);
        _reads.Gate.Arm(HostedModelReadHook.READ_DONE);
        var removing = Client.DeleteAsync($"{BASE}/models/or-gpt-4.1-nano");
        await _reads.Gate.EnteredAsync();

        (await PutDefaultAsync("or-gpt-4.1-nano")).EnsureSuccessStatusCode();
        _reads.Gate.Release();
        using var response = await removing;

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await RowAsync("or-gpt-4.1-nano")).RemovedAt.ShouldBeNull();
        (await CurrentAsync()).DefaultModelId.ShouldBe("or-gpt-4.1-nano");
    }

    [Test]
    public async Task SetDefault_WhenRemoveCommitsFirst_ShouldRefuseAndKeepTheOldDefault()
    {
        await HostedModelSeed.AddAsync(Client, "anthropic/claude-haiku-5.5", "Haiku", ["en", "th"]);
        _transactions.Gate.Arm(TransactionStartGate.START);
        var setting = PutDefaultAsync("or-claude-haiku-5.5");
        await _transactions.Gate.EnteredAsync();

        (await Client.DeleteAsync($"{BASE}/models/or-claude-haiku-5.5")).EnsureSuccessStatusCode();
        _transactions.Gate.Release();
        using var response = await setting;

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(response)).ShouldBe("That model isn't in the server config.");
        (await CurrentAsync()).DefaultModelId.ShouldBe(TranslationTestModels.HY);
    }

    [Test]
    public async Task RemoveAndSetDefault_WhenRacedManyTimes_ShouldNeverLeaveARemovedDefault()
    {
        if (!TestDb.IsPostgres)
        {
            Assert.Ignore("Postgres only: SQLite serialises every writer, so there is no interleaving to find.");
        }
        const int ROUNDS = 20;
        var remoteModels = Enumerable.Range(0, ROUNDS).Select(round => $"race/m{round}").ToArray();
        Factory.Services.GetRequiredService<FakeOpenRouter>().Models(remoteModels);
        using var other = ClientFor(TestUser.Ada);

        for (var round = 0; round < ROUNDS; round++)
        {
            await HostedModelSeed.AddAsync(Client, remoteModels[round], $"Race {round}", ["en", "th"]);
            var id = $"or-m{round}";

            var setting = PutDefaultAsync(id, other);
            var removing = Client.DeleteAsync($"{BASE}/models/{id}");
            var (set, removed) = (await setting, await removing);

            var defaultId = (await CurrentAsync()).DefaultModelId;
            Factory.Services.GetRequiredService<TranslationModels>().Find(defaultId!).ShouldNotBeNull($"round {round}: the default {defaultId} is not a live model");
            var outcome = (set.StatusCode, removed.StatusCode);
            outcome.ShouldBeOneOf((HttpStatusCode.OK, HttpStatusCode.Conflict), (HttpStatusCode.BadRequest, HttpStatusCode.OK));
            (await PutDefaultAsync(TranslationTestModels.HY)).EnsureSuccessStatusCode();
        }
    }

    [Test]
    public async Task Remove_WhenAPairUsesTheModel_ShouldKeepTheRowAndRouteItToTheDefault()
    {
        await HostedModelSeed.AddAsync(Client, "mistralai/mistral-small-3.2-24b-instruct", "Mistral", ["en", "th"]);
        (await PostPairAsync("en", "th", "or-mistral-small-3.2-24b-instruct")).EnsureSuccessStatusCode();

        (await Client.DeleteAsync($"{BASE}/models/or-mistral-small-3.2-24b-instruct")).EnsureSuccessStatusCode();

        var view = await (await Client.GetAsync(BASE)).Content.ReadFromJsonAsync<JsonElement>();
        var pair = view.GetProperty("pairs").EnumerateArray().Single(row => row.GetProperty("a").GetString() == "en" && row.GetProperty("b").GetString() == "th");
        pair.GetProperty("modelId").GetString().ShouldBe("or-mistral-small-3.2-24b-instruct");
        var cell = view.GetProperty("routes").EnumerateArray().Single(row => row.GetProperty("a").GetString() == "en" && row.GetProperty("b").GetString() == "th");
        cell.GetProperty("modelId").GetString().ShouldBe(TranslationTestModels.HY);
        (await DeletePairAsync("en", "th")).EnsureSuccessStatusCode();
    }

    [Test]
    public async Task Remove_WhenRemovedTwiceAtOnce_ShouldAnswer200Then404()
    {
        await HostedModelSeed.AddAsync(Client, "google/gemini-3.1-flash-lite", "Flash", ["en", "th"]);
        using var other = ClientFor(TestUser.Ada);

        var both = await Task.WhenAll(Client.DeleteAsync($"{BASE}/models/or-gemini-3.1-flash-lite"), other.DeleteAsync($"{BASE}/models/or-gemini-3.1-flash-lite"));

        both.Select(response => response.StatusCode).Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.NotFound]);
        (await RowAsync("or-gemini-3.1-flash-lite")).RemovedAt.ShouldNotBeNull();
    }

    private async Task<TranslationHostedModelRow> RowAsync(string id)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.TranslationHostedModels.AsNoTracking().SingleAsync(row => row.Id == id);
    }
}

// With no Translation:DefaultModel there is no settings row until the first PUT /default, so both writes meet no row (C4): a
// remove has none to write first, and a set-default inserts it. Each order of the two still ends with a live default.
public abstract class NoSettingsRowFixture : TranslationSettingsFixture
{
    protected readonly HostedModelReadHook _reads = new();
    protected readonly TransactionStartGate _transactions = new();

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config.Remove("Translation:DefaultModel");
            config["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test";
            return config;
        }
    }

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        _reads.AddTo(services);
        _transactions.AddTo(services);
    };

    [SetUp]
    public void NewGates()
    {
        _reads.NewGate();
        _transactions.NewGate();
    }

    [TearDown]
    public void ReleaseGates()
    {
        _reads.Gate.Release();
        _transactions.Gate.Release();
    }
}

[TestFixture]
[CancelAfter(120000)]
public class HostedModelNoRowRemoveTests : NoSettingsRowFixture
{
    [Test]
    public async Task Remove_WhenNoSettingsRowExists_ShouldRemoveTheModelAndWriteNoRow()
    {
        await HostedModelSeed.AddAsync(Client, "google/gemini-2.5-flash-lite", "Gemini", ["en", "th"]);
        (await SettingsRowsAsync()).ShouldBeEmpty();

        (await Client.DeleteAsync($"{BASE}/models/or-gemini-2.5-flash-lite")).EnsureSuccessStatusCode();

        (await SettingsRowsAsync()).ShouldBeEmpty();
    }
}

[TestFixture]
[CancelAfter(120000)]
public class HostedModelNoRowRemoveRaceTests : NoSettingsRowFixture
{
    [Test]
    public async Task Remove_WhenNoRowExistsAndSetDefaultCommitsFirst_ShouldAnswer409()
    {
        await HostedModelSeed.AddAsync(Client, "openai/gpt-4.1-nano", "Nano", ["en", "th"]);
        _reads.Gate.Arm(HostedModelReadHook.READ_DONE);
        var removing = Client.DeleteAsync($"{BASE}/models/or-gpt-4.1-nano");
        await _reads.Gate.EnteredAsync();

        (await PutDefaultAsync("or-gpt-4.1-nano")).EnsureSuccessStatusCode();
        _reads.Gate.Release();
        using var response = await removing;

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await CurrentAsync()).DefaultModelId.ShouldBe("or-gpt-4.1-nano");
        (await SettingsRowsAsync()).Single().DefaultModelId.ShouldBe("or-gpt-4.1-nano");
    }
}

[TestFixture]
[CancelAfter(120000)]
public class HostedModelNoRowSetDefaultRaceTests : NoSettingsRowFixture
{
    [Test]
    public async Task SetDefault_WhenNoRowExistsAndRemoveCommitsFirst_ShouldRefuseAndWriteNoRow()
    {
        await HostedModelSeed.AddAsync(Client, "anthropic/claude-haiku-5.5", "Haiku", ["en", "th"]);
        _transactions.Gate.Arm(TransactionStartGate.START);
        var setting = PutDefaultAsync("or-claude-haiku-5.5");
        await _transactions.Gate.EnteredAsync();

        (await Client.DeleteAsync($"{BASE}/models/or-claude-haiku-5.5")).EnsureSuccessStatusCode();
        _transactions.Gate.Release();
        using var response = await setting;

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await SettingsRowsAsync()).ShouldBeEmpty();
    }
}
