using Microsoft.Extensions.Hosting;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The live model list (SW-1261 C3): config models first, then the OpenRouter rows, reloaded under one lock per pod. The app
// is shared by the fixture's tests, so each test uses ids and remote models of its own and the table's other rows stay.
[TestFixture]
[CancelAfter(120000)]
public class TranslationModelsTests : ApiTestFixture
{
    private readonly FakeLlamaServer _llama = new();
    private readonly HostedModelReadHook _reads = new();
    private readonly RequestHostRecorder _hosts;

    public TranslationModelsTests() => _hosts = new RequestHostRecorder(_llama);

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config())
    {
        ["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test",
    };

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _hosts,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        _reads.AddTo(services);
        FakeEngineSettings.AddTo(services);
    };

    private TranslationModels Models => Factory.Services.GetRequiredService<TranslationModels>();
    private HostedModelRowSeed Seed => new(Factory.Services);
    private ModelHealthPoller Poller => Factory.Services.GetRequiredService<ModelHealthPoller>();

    [OneTimeTearDown]
    public void DisposeLlama()
    {
        _hosts.Dispose();
        _llama.Dispose();
    }

    [SetUp]
    public void NewGate() => _reads.NewGate();

    [TearDown]
    public void ResetHooks()
    {
        _reads.Gate.Release();
        _reads.Fail = false;
        _llama.Reset();
        _hosts.Reset();
        Factory.Services.GetRequiredService<FakeEngineSettings>().Reset();
        Factory.Services.GetRequiredService<FakeOpenRouter>().Reset();
    }

    [Test]
    public async Task Reload_WhenALiveRowExists_ShouldListItAfterTheConfigModels()
    {
        var older = Clock.GetUtcNow().AddMinutes(-5);
        await Seed.AddAsync("or-b-list", "acme/list-b", "Second", ["en", "th"], createdAt: older);
        await Seed.AddAsync("or-a-list", "acme/list-a", "First", ["en", "th"], createdAt: older);

        var ids = Models.Models.Select(model => model.Id).ToList();

        ids.Take(2).ShouldBe([TranslationTestModels.HY, TranslationTestModels.GEMMA]);
        ids.Skip(2).Where(id => id.EndsWith("-list", StringComparison.Ordinal)).ShouldBe(["or-a-list", "or-b-list"]);
        var hosted = Models.Find("or-a-list").ShouldNotBeNull();
        hosted.ShouldBe(new TranslationModelOptions(
            "or-a-list", "First", OpenRouterApi.SITE, ModelAdapter.OpenRouter, hosted.Languages, 3000, 8, null,
            new OpenRouterOptions("acme/list-a", true, true, older, null)));
        hosted.Languages.ShouldBe(["en", "th"]);
        Models.DefaultModel.ShouldBe(TranslationTestModels.HY);
    }

    [Test]
    public async Task Reload_WhenTheRowIsRemoved_ShouldDropItAndKeepItsName()
    {
        await Seed.AddAsync("or-gone", "acme/gone", "Gone model");

        await Seed.RemoveAsync("or-gone");

        Models.Find("or-gone").ShouldBeNull();
        Models.RemovedName("or-gone").ShouldBe("Gone model");
        Models.RemovedName("or-never-existed").ShouldBeNull();
        Models.RemovedName(TranslationTestModels.HY).ShouldBeNull();
    }

    [Test]
    public async Task Reload_WhenARowIdMatchesAConfigModel_ShouldKeepTheConfigModel()
    {
        await Seed.AddAsync(TranslationTestModels.GEMMA, "acme/clash", "Impostor");

        var matching = Models.Models.Where(model => model.Id == TranslationTestModels.GEMMA).ToList();

        var kept = matching.ShouldHaveSingleItem();
        kept.Adapter.ShouldBe(ModelAdapter.TranslateGemma);
        kept.DisplayName.ShouldBe("TranslateGemma 4B");
        kept.OpenRouter.ShouldBeNull();
    }

    [Test]
    public async Task Reload_WhenARowHasALanguageNoLongerInTheCatalogue_ShouldDropThatCode()
    {
        await Seed.AddAsync("or-oldlang", "acme/oldlang", languages: ["th", "xx-gone", "en"]);

        Models.Find("or-oldlang").ShouldNotBeNull().Languages.ShouldBe(["en", "th"]);
    }

    [Test]
    public async Task Reload_WhenTwoRunAtOnce_ShouldEndWithTheNewestRows()
    {
        await Seed.AddAsync("or-race-one", "acme/race-one");
        _reads.Gate.Arm(HostedModelReadHook.READ_DONE);
        var first = Models.ReloadAsync(CancellationToken.None);
        await _reads.Gate.EnteredAsync();
        // The first reload has read the old rows and not yet swapped them in.
        await Seed.AddWithoutReloadAsync("or-race-two", "acme/race-two");
        var second = Models.ReloadAsync(CancellationToken.None);

        _reads.Gate.Release();
        var both = Task.WhenAll(first, second);
        (await Task.WhenAny(both, Task.Delay(Gate.DefaultLimit))).ShouldBeSameAs(both);
        await both;

        Models.Find("or-race-one").ShouldNotBeNull();
        Models.Find("or-race-two").ShouldNotBeNull();
    }

    [Test]
    public async Task Reload_WhenItFails_ShouldThrowAndKeepTheOldList()
    {
        await Seed.AddAsync("or-keep", "acme/keep");
        _reads.Fail = true;

        await Should.ThrowAsync<InvalidOperationException>(() => Models.ReloadAsync(CancellationToken.None));

        Models.Find("or-keep").ShouldNotBeNull();
    }

    [Test]
    public async Task Startup_WhenARowExists_ShouldListItBeforeTheFirstPoll()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var reads = new HostedModelReadHook { SkipReads = 1 };
        var config = new Dictionary<string, string?>(TranslationTestModels.Config());
        try
        {
            using (var first = TestAppFactory.Create(dbPath, Clock, config))
            {
                await new HostedModelRowSeed(first.Services).AddAsync("or-startup", "acme/startup");
            }
            // The second host's first poll is held at its own reload, so only the startup load can have listed the row.
            reads.Gate.Arm(HostedModelReadHook.READ);
            using var second = TestAppFactory.Create(dbPath, Clock, config, configureServices: reads.AddTo);
            try
            {
                var models = second.Services.GetRequiredService<TranslationModels>();
                await reads.Gate.EnteredAsync();

                models.Find("or-startup").ShouldNotBeNull();
            }
            finally
            {
                reads.Gate.Release();
            }
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Translate_WhenAPairOverrideNamesAHostedModel_ShouldRouteToIt()
    {
        await Seed.AddAsync("or-routed", "acme/routed");
        var settings = Factory.Services.GetRequiredService<FakeEngineSettings>();
        settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [new PairOverride("en", "th", "or-routed", Clock.GetUtcNow(), null)]));

        var result = await Factory.Services.GetRequiredService<ITranslator>().TranslateAsync(
            new TranslationRequest("Hello", "en", "th", TranslationContext.None, TranslationSource.Live), CancellationToken.None);

        // With the key set (C6 is live), the call reaches the OpenRouter double and is answered.
        result.ModelId.ShouldBe("or-routed");
        result.Outcome.ShouldBe(TranslationOutcome.Translated);
        result.Via.ShouldBe(RouteKind.Override);
    }

    [Test]
    public async Task Call_WhenAHostedModelHasOneSlotAndTwoCallsRun_ShouldMakeTheSecondWait()
    {
        await Seed.AddAsync("or-one-slot", "acme/one-slot", parallel: 1);
        var slots = Factory.Services.GetRequiredService<SlideWorks.WebApi.Features.TranslationEngine.Models.ModelSlots>();
        await slots.WaitAsync("or-one-slot", CancellationToken.None);
        var second = slots.WaitAsync("or-one-slot", CancellationToken.None);

        second.IsCompleted.ShouldBeFalse();
        slots.Busy("or-one-slot").ShouldBe(1);
        slots.Release("or-one-slot");
        (await Task.WhenAny(second, Task.Delay(Gate.DefaultLimit))).ShouldBeSameAs(second);
        slots.Release("or-one-slot");
        slots.Busy("or-one-slot").ShouldBe(0);
        slots.Busy("or-unknown").ShouldBe(0);
    }

    [Test]
    public async Task Release_WhenTheModelWasRemovedAfterTheSlotWasTaken_ShouldStillFreeTheSlot()
    {
        await Seed.AddAsync("or-removed-held", "acme/removed-held", parallel: 1);
        var slots = Factory.Services.GetRequiredService<SlideWorks.WebApi.Features.TranslationEngine.Models.ModelSlots>();
        await slots.WaitAsync("or-removed-held", CancellationToken.None);
        var waiting = slots.WaitAsync("or-removed-held", CancellationToken.None);
        await Seed.RemoveAsync("or-removed-held");
        Models.Find("or-removed-held").ShouldBeNull();

        Should.NotThrow(() => slots.Release("or-removed-held"));

        // The call that was already waiting gets the freed slot.
        (await Task.WhenAny(waiting, Task.Delay(Gate.DefaultLimit))).ShouldBeSameAs(waiting);
        slots.Release("or-removed-held");
    }

    [Test]
    public async Task Poll_WhenAHostedModelExists_ShouldNotCallItsHealthEndpoint()
    {
        await Seed.AddAsync("or-no-health", "acme/no-health");

        await Poller.PollOnceAsync(CancellationToken.None);

        // C7: a hosted model is never sent to llama-server's /health. The poll makes one GET /key, and its answer sets the state.
        Poller.StatusOf("or-no-health").State.ShouldBe(ModelHealthState.Up);
        Poller.StatusOf(TranslationTestModels.HY).State.ShouldBe(ModelHealthState.Up);
        _hosts.Hosts.ShouldNotContain(host => host.Contains("openrouter.ai", StringComparison.Ordinal));
        var requests = Factory.Services.GetRequiredService<FakeOpenRouter>().Requests;
        requests.Select(request => request.Path).ShouldBe(["/api/v1/key"]);
        Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, null));
    }

    [Test]
    public async Task Poll_WhenAHostedModelIsAddedElsewhere_ShouldListItAfterThePoll()
    {
        await Seed.AddWithoutReloadAsync("or-other-pod", "acme/other-pod");
        Models.Find("or-other-pod").ShouldBeNull();

        await Poller.PollOnceAsync(CancellationToken.None);

        Models.Find("or-other-pod").ShouldNotBeNull();
    }

    [Test]
    public async Task Poll_WhenTheReloadFails_ShouldStillCheckTheConfigModels()
    {
        _llama.Down(TranslationTestModels.GEMMA_HOST);
        _reads.Fail = true;

        await Poller.PollOnceAsync(CancellationToken.None);

        Poller.StatusOf(TranslationTestModels.GEMMA).State.ShouldBe(ModelHealthState.Down);
        Poller.StatusOf(TranslationTestModels.HY).State.ShouldBe(ModelHealthState.Up);
    }

    [Test]
    public async Task Poll_WhenItRunsDuringAReload_ShouldFinishOnceTheReloadDoes()
    {
        _reads.Gate.Arm(HostedModelReadHook.READ);
        var reload = Models.ReloadAsync(CancellationToken.None);
        await _reads.Gate.EnteredAsync();

        var poll = Poller.PollOnceAsync(CancellationToken.None);
        poll.IsCompleted.ShouldBeFalse();
        _reads.Gate.Release();
        await Task.WhenAll(reload, poll);

        Poller.StatusOf(TranslationTestModels.HY).State.ShouldBe(ModelHealthState.Up);
    }

    [Test]
    public void Poller_WhenResolved_ShouldStillBeTheOneInstanceForEverySeam()
    {
        Factory.Services.GetRequiredService<IModelHealth>().ShouldBeSameAs(Poller);
        Factory.Services.GetServices<IHostedService>().OfType<ModelHealthPoller>().ShouldHaveSingleItem().ShouldBeSameAs(Poller);
    }
}
