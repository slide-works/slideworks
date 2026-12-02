using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The first health check (SW-943 K7) runs in the background after start. Both hosts are held before the app starts, so the
// first check is still waiting while the app is already up: StartAsync did not wait for it, and every model is Unknown.
[TestFixture]
[CancelAfter(60000)]
public class ModelHealthStartTests : ApiTestFixture
{
    private readonly FakeLlamaServer _llama = Held();

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _llama,
    };

    [OneTimeTearDown]
    public void DisposeLlama()
    {
        _llama.Reset();
        _llama.Dispose();
    }

    [Test]
    public async Task Start_WhenFirstPollPending_ShouldNotBlockStartup()
    {
        var poller = Factory.Services.GetRequiredService<ModelHealthPoller>();
        using var health = await Client.GetAsync("/health");
        await Within(_llama.WhenHeld(TranslationTestModels.HY_HOST));

        health.IsSuccessStatusCode.ShouldBeTrue();
        poller.StatusOf(TranslationTestModels.HY).State.ShouldBe(ModelHealthState.Unknown);
    }

    [Test]
    public async Task StatusOf_WhenNotYetPolled_ShouldReportUnknown()
    {
        await Within(_llama.WhenHeld(TranslationTestModels.GEMMA_HOST));

        var status = Factory.Services.GetRequiredService<IModelHealth>().StatusOf(TranslationTestModels.GEMMA);

        status.ShouldBe(new ModelHealthStatus(ModelHealthState.Unknown, null));
    }

    private static FakeLlamaServer Held()
    {
        var llama = new FakeLlamaServer();
        llama.Hold(TranslationTestModels.HY_HOST);
        llama.Hold(TranslationTestModels.GEMMA_HOST);
        return llama;
    }

    private static async Task Within(Task task)
    {
        await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(30)));
        task.IsCompleted.ShouldBeTrue("The first health check never reached the held host.");
    }
}
