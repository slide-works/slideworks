using System.Text.Json;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Models;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Models;

// The OpenRouter half of the real IModelCaller (SW-1261 C6) over FakeOpenRouter, with models added through the admin
// routes as Ada. The fixture shares one app and database, so each test adds a remote model of its own and removes it again.
[TestFixture]
public class OpenRouterCallerTests : ApiTestFixture
{
    private const string KEY = "sk-or-v1-test-secret";
    private const string HASTE = "google/gemini-2.5-flash-lite";
    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(10);

    private readonly FakeLlamaServer _llama = new();
    private readonly CountingAdapter _builds = new(new OpenRouterAdapter());
    private CapturingLoggerProvider _logs = null!;

    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = new Dictionary<string, string?>(TranslationTestModels.Config())
            {
                ["Translation:OpenRouter:ApiKey"] = KEY,
            };
            return config;
        }
    }

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _llama,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeTranslationMetrics.AddTo(services);
        services.RemoveAll<IPromptAdapter>();
        services.AddSingleton<IPromptAdapter>(new HyMt2Adapter());
        services.AddSingleton<IPromptAdapter>(_builds);
        _logs = CapturingLoggerProvider.Replace<LlamaModelCaller>(services);
        CapturingLoggerProvider.Replace<TranslationModels>(services);
    };

    [OneTimeTearDown]
    public void DisposeLlama() => _llama.Dispose();

    private IModelCaller Caller => Factory.Services.GetRequiredService<IModelCaller>();

    private FakeOpenRouter OpenRouter => Factory.Services.GetRequiredService<FakeOpenRouter>();

    [TearDown]
    public void ResetFakes()
    {
        OpenRouter.Reset();
        _llama.Reset();
        _builds.Reset();
        Factory.Services.GetRequiredService<FakeTranslationMetrics>().Reset();
    }

    [Test]
    public async Task Call_WhenHostedModel_ShouldPostModelAndBearerKey()
    {
        await using var model = await AddAsync(HASTE);

        var result = await Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);

        result.Outcome.ShouldBe(TranslationOutcome.Translated);
        var chat = Chats().ShouldHaveSingleItem();
        (chat.Method, chat.Path, chat.Authorization).ShouldBe((HttpMethod.Post, "/api/v1/chat/completions", $"Bearer {KEY}"));
        chat.Body!.Value.GetProperty("model").GetString().ShouldBe(HASTE);
        chat.Body.Value.GetProperty("temperature").GetDouble().ShouldBe(0);
        chat.Body.Value.GetProperty("max_tokens").GetInt32().ShouldBeGreaterThanOrEqualTo(64);
        chat.Body.Value.GetProperty("messages").GetArrayLength().ShouldBe(2);
        chat.Body.Value.GetProperty("response_format").GetProperty("type").GetString().ShouldBe("json_schema");
    }

    [Test]
    public async Task Call_WhenBothSwitchesOn_ShouldSendDenyAndReasoningOff()
    {
        await using var model = await AddAsync(HASTE);

        await Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);

        var body = Chats().ShouldHaveSingleItem().Body!.Value;
        body.GetProperty("provider").GetProperty("data_collection").GetString().ShouldBe("deny");
        body.GetProperty("reasoning").GetProperty("enabled").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Call_WhenSwitchesOff_ShouldLeaveProviderAndReasoningOut()
    {
        await using var model = await AddAsync(HASTE, denyDataCollection: false, reasoningOff: false);

        await Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);

        var body = Chats().ShouldHaveSingleItem().Body!.Value;
        body.TryGetProperty("provider", out _).ShouldBeFalse();
        body.TryGetProperty("reasoning", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Call_WhenUnscripted_ShouldReturnTheEchoAndUsage()
    {
        await using var model = await AddAsync(HASTE);

        var result = await Caller.CallAsync(model.Id, Request("Put it into the box.", glossary: true), CancellationToken.None);

        (result.Outcome, result.Text, result.TokensIn, result.TokensOut, result.GlossarySent)
            .ShouldBe((TranslationOutcome.Translated, "Put it into the box. [Thai]", FakeOpenRouter.UNSCRIPTED_TOKENS, FakeOpenRouter.UNSCRIPTED_TOKENS, true));
        Factory.Services.GetRequiredService<FakeTranslationMetrics>().RecordsFor(model.Id).ShouldHaveSingleItem().Outcome.ShouldBe(TranslationOutcome.Translated);
    }

    [Test]
    public async Task Call_WhenKeyRefused_ShouldBeUnreachable()
    {
        await using var model = await AddAsync(HASTE);
        OpenRouter.KeyRefused();

        var result = await Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((TranslationOutcome.Unreachable, null));
        Chats().ShouldHaveSingleItem().Authorization.ShouldBe($"Bearer {KEY}");
    }

    [Test]
    public async Task Call_WhenOutOfCredit_ShouldBeUnreachable()
    {
        await using var model = await AddAsync(HASTE);
        OpenRouter.OutOfCredit();

        var result = await Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((TranslationOutcome.Unreachable, null));
        Chats().ShouldHaveSingleItem().Authorization.ShouldBe($"Bearer {KEY}");
    }

    [Test]
    public async Task Call_WhenEmptyContent_ShouldBeUnreachable()
    {
        await using var model = await AddAsync(HASTE);
        OpenRouter.Answer(HASTE, "", 1, 1);

        var result = await Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);

        result.Outcome.ShouldBe(TranslationOutcome.Unreachable);
    }

    [Test]
    public async Task Call_WhenTheModelAnswersBack_ShouldRetryOnceWarmerThenBeUnreachable()
    {
        await using var model = await AddAsync(HASTE);
        OpenRouter.Answer(HASTE, "I can only translate the caption text, so I'll translate what you've given me here: สวัสดี", 30, 20);

        var result = await Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);

        (result.Outcome, result.Text, result.TokensIn, result.TokensOut).ShouldBe((TranslationOutcome.Unreachable, null, 60, 40));
        var chats = Chats();
        chats.Count.ShouldBe(LlamaModelCaller.HOSTED_ATTEMPTS);
        chats[0].Body!.Value.GetProperty("temperature").GetDouble().ShouldBe(0);
        chats[1].Body!.Value.GetProperty("temperature").GetDouble().ShouldBe(LlamaModelCaller.RETRY_TEMPERATURE);
        _logs.Lines.ShouldContain(line => line.Contains("not-json", StringComparison.Ordinal));
        _logs.Lines.ShouldAllBe(line => !line.Contains("สวัสดี", StringComparison.Ordinal) && !line.Contains("Hello", StringComparison.Ordinal));
        Factory.Services.GetRequiredService<FakeTranslationMetrics>().RecordsFor(model.Id).ShouldHaveSingleItem().Outcome.ShouldBe(TranslationOutcome.Unreachable);
    }

    [Test]
    public async Task Call_WhenJsonInACodeFence_ShouldReturnTheTranslationFirstTime()
    {
        await using var model = await AddAsync(HASTE);
        OpenRouter.Answer(HASTE, "```json\n{\"translation\": \"สวัสดี\"}\n```", 21, 7);

        var result = await Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);

        (result.Outcome, result.Text, result.TokensIn, result.TokensOut).ShouldBe((TranslationOutcome.Translated, "สวัสดี", 21, 7));
        Chats().ShouldHaveSingleItem();
    }

    [Test]
    public async Task Call_WhenHeldPastTimeout_ShouldBeTimedOutAndNotRetried()
    {
        await using var model = await AddAsync(HASTE, timeoutMs: 1000);
        OpenRouter.Hold(HASTE);
        var call = Caller.CallAsync(model.Id, Request("Hello"), CancellationToken.None);
        await Arrived(HASTE);

        Clock.Advance(TimeSpan.FromMilliseconds(1000));
        var result = await Finished(call);

        result.Outcome.ShouldBe(TranslationOutcome.TimedOut);
        var chat = Chats().ShouldHaveSingleItem();
        chat.Body!.Value.GetProperty("model").GetString().ShouldBe(HASTE);
        _llama.Requests.ShouldBeEmpty();
        Caller.BusySlots(model.Id).ShouldBe(0);
    }

    [Test]
    public async Task Call_WhenParallelIsOne_ShouldQueueTheSecondCall()
    {
        await using var model = await AddAsync(HASTE, parallel: 1);
        OpenRouter.Hold(HASTE);
        var first = Caller.CallAsync(model.Id, Request("One"), CancellationToken.None);
        await Arrived(HASTE);
        var second = Caller.CallAsync(model.Id, Request("Two"), CancellationToken.None);

        Chats().Count.ShouldBe(1);
        Caller.BusySlots(model.Id).ShouldBe(1);
        // The second call is queued behind the slot: it has built no prompt and sent nothing.
        _builds.Count.ShouldBe(1);
        OpenRouter.Release(HASTE);
        var firstResult = await Finished(first);
        var secondResult = await Finished(second);

        (firstResult.Outcome, secondResult.Outcome).ShouldBe((TranslationOutcome.Translated, TranslationOutcome.Translated));
        Chats().Count.ShouldBe(2);
        _builds.Count.ShouldBe(2);
    }

    [Test]
    public async Task Call_WhenTwoModels_ShouldKeepTheirSlotsIndependent()
    {
        await using var one = await AddAsync(HASTE, parallel: 1);
        await using var two = await AddAsync("openai/gpt-4.1-nano", parallel: 1);
        OpenRouter.Hold(HASTE);
        var held = Caller.CallAsync(one.Id, Request("One"), CancellationToken.None);
        await Arrived(HASTE);

        var other = await Finished(Caller.CallAsync(two.Id, Request("Two"), CancellationToken.None));

        other.Outcome.ShouldBe(TranslationOutcome.Translated);
        (Caller.BusySlots(one.Id), Caller.BusySlots(two.Id)).ShouldBe((1, 0));
        OpenRouter.Release(HASTE);
        await Finished(held);
    }

    [Test]
    public async Task Call_WhenModelRemovedInFlight_ShouldFinishAndFreeItsSlot()
    {
        await using var model = await AddAsync(HASTE, parallel: 1);
        OpenRouter.Hold(HASTE);
        var first = Caller.CallAsync(model.Id, Request("One"), CancellationToken.None);
        await Arrived(HASTE);
        var second = Caller.CallAsync(model.Id, Request("Two"), CancellationToken.None);

        await HostedModelSeed.RemoveAsync(Client, model.Id);
        OpenRouter.Release(HASTE);
        var firstResult = await Finished(first);
        var secondResult = await Finished(second);

        // The second call was already waiting on the one slot, so it only finishes if the first call's release worked
        // after the model had left the list.
        (firstResult.Outcome, firstResult.Text).ShouldBe((TranslationOutcome.Translated, "One [Thai]"));
        (secondResult.Outcome, secondResult.Text).ShouldBe((TranslationOutcome.Translated, "Two [Thai]"));
    }

    [Test]
    public async Task Call_WhenCallerCancels_ShouldThrowAndNotBeATimeout()
    {
        await using var model = await AddAsync(HASTE);
        OpenRouter.Hold(HASTE);
        using var cancelled = new CancellationTokenSource();
        var call = Caller.CallAsync(model.Id, Request("Hello"), cancelled.Token);
        await Arrived(HASTE);

        await cancelled.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(() => call);
        Factory.Services.GetRequiredService<FakeTranslationMetrics>().RecordsFor(model.Id).ShouldBeEmpty();
    }

    [Test]
    public async Task Call_WhenThaiNextToLatinNames_ShouldEchoWhole()
    {
        await using var model = await AddAsync(HASTE);
        const string text = "ใช้ Kubernetes กับ PostgreSQL เพื่อ deploy";

        var result = await Caller.CallAsync(model.Id, Request(text, from: "th", to: "en"), CancellationToken.None);

        result.Text.ShouldBe($"{text} [English]");
    }

    [Test]
    public async Task Call_WhenAnswered_ShouldNeverLogTheKeyOrText()
    {
        await using var model = await AddAsync(HASTE);
        const string text = "A very private sentence";

        var result = await Caller.CallAsync(model.Id, Request(text, glossary: true), CancellationToken.None);

        result.Outcome.ShouldBe(TranslationOutcome.Translated);
        Chats().ShouldHaveSingleItem().Authorization.ShouldBe($"Bearer {KEY}");
        _logs.Lines.ShouldAllBe(line => !line.Contains(KEY, StringComparison.Ordinal) && !line.Contains(text, StringComparison.Ordinal));
    }

    [Test]
    public async Task Call_WhenHyMt2Model_ShouldSendTheSameBodyAsBefore()
    {
        var result = await Caller.CallAsync(TranslationTestModels.HY, Request("Hello"), CancellationToken.None);

        result.Outcome.ShouldBe(TranslationOutcome.Translated);
        var body = _llama.RequestsTo(TranslationTestModels.HY_HOST).ShouldHaveSingleItem();
        body.GetRawText().ShouldBe(
            """{"messages":[{"role":"user","content":"Keep code identifiers, commands, file names and product names exactly as written.\n\nTranslate the following text into Thai, and you must ONLY output the translated result without any additional explanation:\n\nHello"}],"temperature":0,"max_tokens":%MAX%}"""
                .Replace("%MAX%", body.GetProperty("max_tokens").GetInt32().ToString()));
        OpenRouter.Requests.ShouldBeEmpty();
    }

    private static TranslationRequest Request(string text, string from = "en", string to = "th", bool glossary = false)
        => new(text, from, to, glossary ? new TranslationContext(["A slide line"], [new GlossaryTerm("box", "กล่อง")], ["Earlier"]) : TranslationContext.None, TranslationSource.Live);

    private List<(HttpMethod Method, string Path, string? Authorization, JsonElement? Body)> Chats()
        => [.. OpenRouter.Requests.Where(request => request.Path == "/api/v1/chat/completions")];

    private async Task<AddedModel> AddAsync(string remote, int timeoutMs = 3000, int parallel = 8, bool denyDataCollection = true, bool reasoningOff = true)
    {
        var name = "Test " + remote;
        var view = await HostedModelSeed.AddAsync(Client, remote, name, ["en", "th", "ja", "ko"], timeoutMs, parallel, denyDataCollection, reasoningOff);
        // An Id is never reused, so a model added again after a removal takes a suffix: read the Id back by its name.
        var id = view.GetProperty("models").EnumerateArray().Single(m => m.GetProperty("displayName").GetString() == name).GetProperty("id").GetString()!;
        return new AddedModel(id, Client);
    }

    private async Task Arrived(string remote)
    {
        var arrived = OpenRouter.WhenHeld(remote);
        (await Task.WhenAny(arrived, Task.Delay(_bound))).ShouldBeSameAs(arrived);
    }

    private static async Task<ModelCallResult> Finished(Task<ModelCallResult> call)
    {
        (await Task.WhenAny(call, Task.Delay(_bound))).ShouldBeSameAs(call);
        return await call;
    }

    // Wraps the OpenRouter adapter and counts the prompts built, to show a queued call builds none until it has a slot.
    private sealed class CountingAdapter(IPromptAdapter inner) : IPromptAdapter
    {
        private int _count;

        public int Count => Volatile.Read(ref _count);

        public ModelAdapter Adapter => inner.Adapter;

        public BuiltChat Build(TranslationRequest request)
        {
            Interlocked.Increment(ref _count);
            return inner.Build(request);
        }

        public void Reset() => Interlocked.Exchange(ref _count, 0);
    }

    private sealed class AddedModel(string id, HttpClient admin) : IAsyncDisposable
    {
        public string Id { get; } = id;

        // Removing an already removed model answers 404, which a test that removed it itself ignores.
        public async ValueTask DisposeAsync() => (await admin.DeleteAsync($"/api/admin/translations/models/{Id}")).Dispose();
    }
}

// A host with no OpenRouter key: a saved OpenRouter model is Unreachable without a call.
[TestFixture]
public class OpenRouterCallerNoKeyTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    [Test]
    public async Task Call_WhenNoKey_ShouldBeUnreachableWithoutACall()
    {
        await new HostedModelRowSeed(Factory.Services).AddAsync("or-nokey", "google/gemini-2.5-flash-lite", "No key", ["en", "th"]);
        var fake = Factory.Services.GetRequiredService<FakeOpenRouter>();

        var result = await Factory.Services.GetRequiredService<IModelCaller>()
            .CallAsync("or-nokey", new TranslationRequest("Hello", "en", "th", TranslationContext.None, TranslationSource.Live), CancellationToken.None);

        (result.Outcome, result.Text).ShouldBe((TranslationOutcome.Unreachable, null));
        fake.Requests.ShouldBeEmpty();
    }
}
