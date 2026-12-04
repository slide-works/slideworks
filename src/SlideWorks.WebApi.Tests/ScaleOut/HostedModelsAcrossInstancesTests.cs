using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// An OpenRouter model added or removed on one pod, as the other pod sees it (SW-1261 C8): instance A and B on one database and
// one Redis prefix (TwoInstances runs on Postgres and Redis whatever tier the run is on), each with the OpenRouter key set.
// A write on A reloads A, then signals; B reloads when the signal reaches it, and a signal B missed is made up at B's next poll.
[TestFixture]
[CancelAfter(120000)]
public class HostedModelsAcrossInstancesTests
{
    private const string BASE = "/api/admin/translations";

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    [Test]
    public async Task Add_WhenMadeOnPodA_ShouldListOnPodBWithoutWaiting()
    {
        await using var pods = await StartAsync();
        var reloadedOnB = Signals(pods.B).Expect<HostedModelsChanged>();
        using var onA = pods.A.ClientFor(TestUser.Ada);
        using var onB = pods.B.ClientFor(TestUser.Ada);

        await AddAsync(onA, "google/gemini-2.5-flash-lite", "Gemini");

        await Bounded.AwaitAsync(reloadedOnB, "pod B to reload", Gate.DefaultLimit);
        pods.B.Services.GetRequiredService<TranslationModels>().Find("or-gemini-2.5-flash-lite").ShouldNotBeNull();
        (await ModelIdsAsync(onB)).ShouldContain("or-gemini-2.5-flash-lite");
    }

    [Test]
    public async Task Remove_WhenMadeOnPodA_ShouldStopRoutingOnPodB()
    {
        await using var pods = await StartAsync();
        using var onA = pods.A.ClientFor(TestUser.Ada);
        using var onB = pods.B.ClientFor(TestUser.Ada);
        var addedOnB = Signals(pods.B).Expect<HostedModelsChanged>();
        await AddAsync(onA, "openai/gpt-4.1-nano", "Nano");
        await Bounded.AwaitAsync(addedOnB, "pod B to list the model", Gate.DefaultLimit);
        using (var paired = await onA.PostAsJsonAsync($"{BASE}/pairs", new { a = "en", b = "th", modelId = "or-gpt-4.1-nano" }))
        {
            paired.EnsureSuccessStatusCode();
        }
        await Bounded.UntilAsync(async () => await RoutedModelAsync(onB) == "or-gpt-4.1-nano", "pod B to route the pair to the hosted model", Gate.DefaultLimit);
        var removedOnB = Signals(pods.B).Expect<HostedModelsChanged>();

        (await onA.DeleteAsync($"{BASE}/models/or-gpt-4.1-nano")).EnsureSuccessStatusCode();

        await Bounded.AwaitAsync(removedOnB, "pod B to reload", Gate.DefaultLimit);
        var view = await onB.GetFromJsonAsync<JsonElement>(BASE);
        var routed = RouteModelId(view);
        routed.ShouldNotBe("or-gpt-4.1-nano");
        routed.ShouldBe(view.GetProperty("defaultModelId").GetString());
    }

    [Test]
    public async Task Add_WhenTheSignalIsLost_ShouldListOnPodBAfterItsNextPoll()
    {
        await using var pods = await StartAsync();
        Signals(pods.B).Lose<HostedModelsChanged>();
        using var onA = pods.A.ClientFor(TestUser.Ada);

        await AddAsync(onA, "anthropic/claude-haiku-5.5", "Haiku");

        var onB = pods.B.Services.GetRequiredService<TranslationModels>();
        onB.Find("or-claude-haiku-5.5").ShouldBeNull();
        await pods.B.Services.GetRequiredService<ModelHealthPoller>().PollOnceAsync(CancellationToken.None);
        onB.Find("or-claude-haiku-5.5").ShouldNotBeNull();
    }

    private Task<TwoInstances> StartAsync()
        => TwoInstances.StartAsync(
            _clock,
            extraConfig: new Dictionary<string, string?> { ["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test" },
            configureServices: services => services.Decorate<IPodSignals>((_, inner) => new SwitchableSignals(inner)));

    private static SwitchableSignals Signals(TwoInstances.Instance pod) => (SwitchableSignals)pod.Services.GetRequiredService<IPodSignals>();

    private static async Task AddAsync(HttpClient admin, string remoteModel, string displayName)
    {
        using var response = await admin.PostAsJsonAsync($"{BASE}/models", new
        {
            remoteModel,
            displayName,
            languages = new[] { "en", "th" },
            timeoutMs = 3000,
            parallel = 8,
            denyDataCollection = true,
            reasoningOff = true,
        });
        response.EnsureSuccessStatusCode();
    }

    // The route map pod B builds from its own model list and settings: the model the en and th pair is sent to.
    private static async Task<string?> RoutedModelAsync(HttpClient admin) => RouteModelId(await admin.GetFromJsonAsync<JsonElement>(BASE));

    private static string? RouteModelId(JsonElement view)
        => view.GetProperty("routes").EnumerateArray()
            .Single(cell => cell.GetProperty("a").GetString() == "en" && cell.GetProperty("b").GetString() == "th")
            .GetProperty("modelId").GetString();

    private static async Task<List<string?>> ModelIdsAsync(HttpClient admin)
    {
        var view = await admin.GetFromJsonAsync<JsonElement>(BASE);
        return [.. view.GetProperty("models").EnumerateArray().Select(model => model.GetProperty("id").GetString())];
    }
}
