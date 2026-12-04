using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Features.TranslationEngine.Settings;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// Adding and removing an OpenRouter model when the timing is bad (SW-1261 C4): a model added twice, a lock that lapsed, a lock
// that can't be had, and other pods that can't be told. Each test names remote models of its own, because the fixture shares
// one database. The host's locks and pod signals are switchable, and every test puts them back in its teardown.
[TestFixture]
[CancelAfter(120000)]
public class HostedModelRaceTests : TranslationSettingsFixture
{
    private readonly IdsReadBarrier _ids = new();
    private CapturingLoggerProvider _logs = null!;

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
        _ids.AddTo(services);
        _logs = CapturingLoggerProvider.Replace<HostedModelCommands>(services);
        services.Decorate<ILiveLocks>((_, inner) => new SwitchableLocks(inner));
        services.Decorate<IPodSignals>((_, inner) => new SwitchableSignals(inner));
    };

    private SwitchableLocks Locks => (SwitchableLocks)Factory.Services.GetRequiredService<ILiveLocks>();
    private SwitchableSignals Signals => (SwitchableSignals)Factory.Services.GetRequiredService<IPodSignals>();
    private FakeOpenRouter OpenRouter => Factory.Services.GetRequiredService<FakeOpenRouter>();

    [TearDown]
    public void PutEverythingBack()
    {
        Locks.Behaviour = SwitchableLocks.Mode.Real;
        Signals.Reset();
        _ids.Disarm();
        OpenRouter.Reset();
    }

    [Test]
    public async Task Add_WhenModelAlreadyLive_ShouldAnswer409WithItsName()
    {
        await HostedModelSeed.AddAsync(Client, "google/gemini-2.5-flash-lite", "First", ["en", "th"]);

        var again = await PostModelAsync(Client, "google/gemini-2.5-flash-lite", "Second");

        again.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorAsync(again)).ShouldBe("google/gemini-2.5-flash-lite is already added as First.");
        (await RowsOfAsync("google/gemini-2.5-flash-lite")).Count.ShouldBe(1);
    }

    [Test]
    public async Task Add_WhenTwoAddsOfOneModelRace_ShouldLetOneIn()
    {
        using var other = ClientFor(TestUser.Ada);

        var both = await Task.WhenAll(PostModelAsync(Client, "openai/gpt-4.1-nano", "One"), PostModelAsync(other, "openai/gpt-4.1-nano", "Two"));

        both.Select(response => response.StatusCode).Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.Conflict]);
        (await RowsOfAsync("openai/gpt-4.1-nano")).Count.ShouldBe(1);
    }

    // The lock lapsed: both adds pass the duplicate read before either inserts. The unique index (or the Id's key, whichever the
    // database reports first, which then retries into the index) refuses the second.
    [Test]
    public async Task Add_WhenTheLockLapsesAndTwoAddsOfOneModelRace_ShouldLetOneInAndAnswer409ForTheOther()
    {
        Locks.Behaviour = SwitchableLocks.Mode.GrantAtOnce;
        _ids.Arm(2);
        using var other = ClientFor(TestUser.Ada);

        var both = await Task.WhenAll(PostModelAsync(Client, "mistralai/mistral-small-3.2-24b-instruct", "One"), PostModelAsync(other, "mistralai/mistral-small-3.2-24b-instruct", "Two"));

        both.Select(response => response.StatusCode).Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.Conflict]);
        (await RowsOfAsync("mistralai/mistral-small-3.2-24b-instruct")).Count.ShouldBe(1);
    }

    [Test]
    public async Task Add_WhenTheLockLapsesAndTwoModelsDeriveOneId_ShouldGiveTheSecondTheNextSuffix()
    {
        OpenRouter.Models("a/x", "b/x");
        Locks.Behaviour = SwitchableLocks.Mode.GrantAtOnce;
        _ids.Arm(2);
        using var other = ClientFor(TestUser.Ada);

        var both = await Task.WhenAll(PostModelAsync(Client, "a/x", "A"), PostModelAsync(other, "b/x", "B"));

        both.Select(response => response.StatusCode).ShouldBe([HttpStatusCode.OK, HttpStatusCode.OK]);
        var ids = (await RowsOfAsync("a/x")).Concat(await RowsOfAsync("b/x")).Select(row => row.Id).Order().ToList();
        ids.ShouldBe(["or-x", "or-x-2"]);
    }

    // Five rows this pod has not reloaded hold the Ids, and every read of the stored Ids is made to hide them, so each attempt picks an Id a stored row already has: the fifth clash is
    // not retried, and the sixth Id is never tried.
    [Test]
    public async Task Add_WhenFiveIdClashesFollowOneAnother_ShouldNotTryASixthAndAnswer500()
    {
        OpenRouter.Models("c/y");
        var seed = new HostedModelRowSeed(Factory.Services);
        string[] taken = ["or-y", "or-y-2", "or-y-3", "or-y-4", "or-y-5"];
        for (var index = 0; index < taken.Length; index++)
        {
            await seed.AddWithoutReloadAsync(taken[index], $"seed/y{index}");
        }
        _ids.HideIds = true;

        var response = await PostModelAsync(Client, "c/y", "Clash");

        response.StatusCode.ShouldBe(HttpStatusCode.InternalServerError);
        (await RowsOfAsync("c/y")).ShouldBeEmpty();
        (await AllIdsAsync()).ShouldNotContain("or-y-6");
    }

    [Test]
    public async Task Add_WhenTheLockIsUnavailable_ShouldAnswer503AndWriteNothing()
    {
        Locks.Behaviour = SwitchableLocks.Mode.Unavailable;

        var response = await PostModelAsync(Client, "anthropic/claude-haiku-5.5", "Haiku");

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await ErrorAsync(response)).ShouldBe("live_unavailable");
        (await RowsOfAsync("anthropic/claude-haiku-5.5")).ShouldBeEmpty();
    }

    [Test]
    public async Task Remove_WhenTheLockIsUnavailable_ShouldAnswer503AndWriteNothing()
    {
        await HostedModelSeed.AddAsync(Client, "google/gemini-3.1-flash-lite", "Flash", ["en", "th"]);
        Locks.Behaviour = SwitchableLocks.Mode.Unavailable;

        var response = await Client.DeleteAsync($"{BASE}/models/or-gemini-3.1-flash-lite");

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await ErrorAsync(response)).ShouldBe("live_unavailable");
        (await RowsOfAsync("google/gemini-3.1-flash-lite")).Single().RemovedAt.ShouldBeNull();
    }

    [Test]
    public async Task Add_WhenPublishFailsAfterCommit_ShouldAnswer200AndKeepTheRow()
    {
        OpenRouter.Models("d/publish-add");
        Signals.FailPublish = true;

        var response = await PostModelAsync(Client, "d/publish-add", "Publish add");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RowsOfAsync("d/publish-add")).Single().Id.ShouldBe("or-publish-add");
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("models").EnumerateArray().Select(model => model.GetProperty("id").GetString()).ShouldContain("or-publish-add");
        _logs.Lines.ShouldContain(line => line.Contains("Hosted model or-publish-add saved; telling the other pods failed", StringComparison.Ordinal));
    }

    [Test]
    public async Task Remove_WhenPublishFailsAfterCommit_ShouldAnswer200()
    {
        OpenRouter.Models("e/publish-remove");
        await HostedModelSeed.AddAsync(Client, "e/publish-remove", "Publish remove", ["en", "th"]);
        Signals.FailPublish = true;

        var response = await Client.DeleteAsync($"{BASE}/models/or-publish-remove");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RowsOfAsync("e/publish-remove")).Single().RemovedAt.ShouldNotBeNull();
        _logs.Lines.ShouldContain(line => line.Contains("Hosted model or-publish-remove saved; telling the other pods failed", StringComparison.Ordinal));
    }

    private static Task<HttpResponseMessage> PostModelAsync(HttpClient client, string remoteModel, string displayName)
        => client.PostAsJsonAsync($"{BASE}/models", new
        {
            remoteModel,
            displayName,
            languages = new[] { "en", "th" },
            timeoutMs = 3000,
            parallel = 8,
            denyDataCollection = true,
            reasoningOff = true,
        });

    private async Task<List<TranslationHostedModelRow>> RowsOfAsync(string remoteModel)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.TranslationHostedModels.AsNoTracking().Where(row => row.RemoteModel == remoteModel).ToListAsync();
    }

    private async Task<List<string>> AllIdsAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.TranslationHostedModels.AsNoTracking().Select(row => row.Id).ToListAsync();
    }
}
