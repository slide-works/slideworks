using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// OpenRouter health and credit (SW-1261 C7): one GET /key per poll answers for every OpenRouter model, and the answer table
// maps each status to a cause and to what the cards show as credit left. FakeOpenRouter answers the documented shapes;
// the key handler below wraps it only for what the fake can't say (a hang, or a 200 with a body of the test's own).
public static class ModelHealthOpenRouterTests
{
    private const string KEY = "sk-or-v1-health-test-key-5c1d";
    private const string VIEW_URL = "/api/admin/translations";

    // Passes every request to FakeOpenRouter, unless a test asks for a hang or a body of its own. Counts what it answers itself.
    public sealed class KeyHandler(FakeOpenRouter fake) : DelegatingHandler(fake)
    {
        private readonly TaskCompletionSource _arrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private string? _body;
        private bool _hang;
        private int _own;

        public int OwnAnswers => Volatile.Read(ref _own);

        public Task Arrived => _arrived.Task;

        public void PassThrough()
        {
            _body = null;
            _hang = false;
        }

        public void Hang() => _hang = true;

        public void AnswerWith(string body) => _body = body;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (_hang)
            {
                _arrived.TrySetResult();
                await Task.Delay(Timeout.Infinite, cancellationToken);
            }
            if (_body is { } body)
            {
                Interlocked.Increment(ref _own);
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            }
            return await base.SendAsync(request, cancellationToken);
        }
    }

    [TestFixture]
    [CancelAfter(60000)]
    public class WithAKey : ApiTestFixture
    {
        private readonly FakeLlamaServer _llama = new();
        private readonly FakeOpenRouter _fake = new();
        private readonly List<string> _seeded = [];
        private static int _cases;
        private KeyHandler _key = null!;
        private CapturingLoggerProvider _logs = null!;

        protected override TestUser SignedInAs => TestUser.Ada;

        protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config()) { [OpenRouterSettings.CONFIG_KEY] = KEY };

        protected override Dictionary<string, HttpMessageHandler> NamedHandlers
        {
            get
            {
                _key = new KeyHandler(_fake);
                return new()
                {
                    [TranslationHttp.CLIENT_NAME] = _llama,
                    [OpenRouterHttp.CLIENT_NAME] = _key,
                };
            }
        }

        protected override Action<IServiceCollection>? ConfigureTestServices => services =>
        {
            FakeEngineSettings.AddTo(services);
            _logs = CapturingLoggerProvider.Replace<ModelHealthPoller>(services);
        };

        private ModelHealthPoller Poller => Factory.Services.GetRequiredService<ModelHealthPoller>();

        private FakeEngineSettings Settings => Factory.Services.GetRequiredService<FakeEngineSettings>();

        private HostedModelRowSeed Seed => new(Factory.Services);

        [OneTimeTearDown]
        public void DisposeHandlers()
        {
            _key.Dispose();
            _llama.Dispose();
        }

        [SetUp]
        public async Task ResetSeams()
        {
            // Drains the poll the host started, so a count below is of this test's polls only.
            await Poller.PollOnceAsync(CancellationToken.None);
            _llama.Reset();
            _fake.Reset();
            _key.PassThrough();
            Settings.Reset();
        }

        [TearDown]
        public async Task RemoveSeededModels()
        {
            foreach (var id in _seeded)
            {
                await Seed.RemoveAsync(id);
            }
            _seeded.Clear();
        }

        [Test]
        public async Task Poll_WhenKeyAnswers200_ShouldMarkEveryOpenRouterModelUp()
        {
            await AddAsync("or-health-up-a");
            await AddAsync("or-health-up-b");

            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-up-a").ShouldBe(new ModelHealthStatus(ModelHealthState.Up, null));
            Poller.StatusOf("or-health-up-b").ShouldBe(new ModelHealthStatus(ModelHealthState.Up, null));
            KeyRequests().ShouldHaveSingleItem().Authorization.ShouldBe($"Bearer {KEY}");
        }

        [Test]
        public async Task Poll_WhenKeyHasALimit_ShouldKeepLimitRemaining()
        {
            await AddAsync("or-health-limit");
            _fake.Key(8.4213m, 10m);

            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, 8.4213m));
            (await CreditLeftAsync("or-health-limit")).ShouldBe("$8.42");
        }

        [Test]
        public async Task Poll_WhenKeyHasNoLimit_ShouldKeepNullRemaining()
        {
            await AddAsync("or-health-nolimit");
            _fake.Key(null);

            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, null));
            (await CreditLeftAsync("or-health-nolimit")).ShouldBe("No limit");
        }

        [Test]
        public async Task Poll_WhenKeyRefused_ShouldMarkDownWithKeyRefused()
        {
            await AddAsync("or-health-refused");
            _fake.KeyRefused();

            await Poller.PollOnceAsync(CancellationToken.None);
            var firstFailure = Clock.GetUtcNow();
            Clock.Advance(TimeSpan.FromMinutes(1));
            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-refused").ShouldBe(new ModelHealthStatus(ModelHealthState.Down, firstFailure, ModelDownCause.KeyRefused));
            (await CardAsync("or-health-refused")).GetProperty("healthLabel").GetString().ShouldBe("OpenRouter refused the key for 1 min");
        }

        [Test]
        public async Task Poll_WhenOutOfCredit_ShouldMarkDownAndCreditZero()
        {
            await AddAsync("or-health-402");
            _fake.OutOfCredit();

            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-402").Cause.ShouldBe(ModelDownCause.OutOfCredit);
            Poller.StatusOf("or-health-402").State.ShouldBe(ModelHealthState.Down);
            Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, 0m));
            (await CreditLeftAsync("or-health-402")).ShouldBe("$0.00");
        }

        [Test]
        public async Task Poll_WhenKeyCheckTimesOut_ShouldMarkDownUnreachable()
        {
            await AddAsync("or-health-timeout");
            _key.Hang();

            var poll = Poller.PollOnceAsync(CancellationToken.None);
            await Bounded.AwaitAsync(_key.Arrived, "The key check arriving");
            Clock.Advance(ModelHealthOptions.Timeout);
            await Bounded.AwaitAsync(poll, "The poll after the key check timed out");

            Poller.StatusOf("or-health-timeout").State.ShouldBe(ModelHealthState.Down);
            Poller.StatusOf("or-health-timeout").Cause.ShouldBe(ModelDownCause.Unreachable);
        }

        [Test]
        public async Task Poll_WhenNoOpenRouterModels_ShouldNotCallKey()
        {
            await AddAsync("or-health-removed");
            _fake.Key(3.5m);
            await Poller.PollOnceAsync(CancellationToken.None);
            KeyRequests().Count.ShouldBe(1);
            Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, 3.5m));

            await Seed.RemoveAsync("or-health-removed");
            _seeded.Remove("or-health-removed");
            await Poller.PollOnceAsync(CancellationToken.None);

            // C7 step 7: with no OpenRouter model /key isn't called and the credit is left as it was.
            KeyRequests().Count.ShouldBe(1);
            Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, 3.5m));
        }

        [Test]
        public async Task Poll_WhenThreeOpenRouterModels_ShouldCallKeyOnce()
        {
            await AddAsync("or-health-three-a");
            await AddAsync("or-health-three-b");
            await AddAsync("or-health-three-c");

            await Poller.PollOnceAsync(CancellationToken.None);

            KeyRequests().Count.ShouldBe(1);
            _fake.Requests.ShouldNotContain(request => request.Path != "/api/v1/key");
        }

        [Test]
        public async Task Poll_WhenOpenRouterDown_ShouldRouteItsPairsToTheDefault()
        {
            await AddAsync("or-health-route");
            Settings.Set(new EngineSettingsSnapshot(TranslationTestModels.HY, [new PairOverride("en", "ja", "or-health-route", Clock.GetUtcNow(), null)]));
            _fake.OutOfCredit();

            await Poller.PollOnceAsync(CancellationToken.None);

            var view = await Client.GetFromJsonAsync<JsonElement>(VIEW_URL);
            var row = view.GetProperty("pairs").EnumerateArray().Single();
            row.GetProperty("modelUp").GetBoolean().ShouldBeFalse();
            row.GetProperty("effectiveKind").GetString().ShouldBe("fallbackToDefault");
            row.GetProperty("effectiveModelId").GetString().ShouldBe(TranslationTestModels.HY);
        }

        [Test]
        public async Task Poll_WhenLimitRemainingIsZero_ShouldMarkOutOfCredit()
        {
            await AddAsync("or-health-zero");
            _fake.Key(0m, 5m);

            await Poller.PollOnceAsync(CancellationToken.None);
            Clock.Advance(TimeSpan.FromMinutes(1));
            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-zero").Cause.ShouldBe(ModelDownCause.OutOfCredit);
            (await CreditLeftAsync("or-health-zero")).ShouldBe("$0.00");
            (await CardAsync("or-health-zero")).GetProperty("healthLabel").GetString().ShouldBe("Out of OpenRouter credit for 1 min");
        }

        [Test]
        public async Task Poll_WhenLimitRemainingIsNegative_ShouldStoreZero()
        {
            await AddAsync("or-health-negative");
            _fake.Key(-3.5m, 5m);

            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-negative").Cause.ShouldBe(ModelDownCause.OutOfCredit);
            Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, 0m));
        }

        [TestCase("not json")]
        [TestCase("[]")]
        [TestCase("{\"label\":\"no data object\"}")]
        [TestCase("{\"data\":{\"label\":\"limit_remaining is missing\"}}")]
        [TestCase("{\"data\":{\"limit_remaining\":\"5\"}}")]
        public async Task Poll_WhenTheAnswerIsMalformed_ShouldMarkBadAnswerAndKeepTheCredit(string body)
        {
            // An Id is never reused, so each case adds its own model.
            var id = $"or-health-malformed-{Interlocked.Increment(ref _cases)}";
            await AddAsync(id);
            _fake.Key(5m, 10m);
            await Poller.PollOnceAsync(CancellationToken.None);
            Poller.StatusOf(id).State.ShouldBe(ModelHealthState.Up);

            _key.AnswerWith(body);
            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf(id).Cause.ShouldBe(ModelDownCause.BadAnswer);
            Poller.StatusOf(id).State.ShouldBe(ModelHealthState.Down);
            (await CreditLeftAsync(id)).ShouldBe("$5.00");
        }

        [Test]
        public async Task Poll_WhenKeyRefusedAfterACreditAnswer_ShouldClearTheCredit()
        {
            await AddAsync("or-health-clear");
            _fake.Key(5m, 10m);
            await Poller.PollOnceAsync(CancellationToken.None);
            Poller.OpenRouterKey.Answered.ShouldBeTrue();

            _fake.KeyRefused();
            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.OpenRouterKey.ShouldBe(OpenRouterKeyCheck.NotChecked);
            (await EntryAsync("or-health-clear")).GetProperty("creditLeft").ValueKind.ShouldBe(JsonValueKind.Null);
        }

        [Test]
        public async Task Poll_WhenUnreachableAfterACreditAnswer_ShouldKeepTheCredit()
        {
            await AddAsync("or-health-keep");
            _fake.Key(5m, 10m);
            await Poller.PollOnceAsync(CancellationToken.None);

            _fake.Down();
            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-keep").Cause.ShouldBe(ModelDownCause.Unreachable);
            Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, 5m));
        }

        [Test]
        public async Task Poll_WhenItRecovers_ShouldClearDownSince()
        {
            await AddAsync("or-health-recover");
            _fake.KeyRefused();
            await Poller.PollOnceAsync(CancellationToken.None);
            Poller.StatusOf("or-health-recover").DownSince.ShouldNotBeNull();

            _fake.Up();
            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-recover").ShouldBe(new ModelHealthStatus(ModelHealthState.Up, null));
        }

        [Test]
        public async Task Poll_WhenAModelIsAddedAfterStart_ShouldCheckItAtTheNextPoll()
        {
            await Poller.PollOnceAsync(CancellationToken.None);
            await AddAsync("or-health-late");
            Poller.StatusOf("or-health-late").State.ShouldBe(ModelHealthState.Unknown);

            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-late").State.ShouldBe(ModelHealthState.Up);
        }

        [Test]
        public async Task Poll_WhenKeyRefused_ShouldNeverLogTheKey()
        {
            await AddAsync("or-health-log");
            _fake.KeyRefused();

            await Poller.PollOnceAsync(CancellationToken.None);
            await Poller.PollOnceAsync(CancellationToken.None);

            _logs.Lines.ShouldContain(line => line.Contains("or-health-log", StringComparison.Ordinal) && line.Contains("KeyRefused", StringComparison.Ordinal));
            _logs.Lines.Count(line => line.Contains("or-health-log", StringComparison.Ordinal)).ShouldBe(1, "A state change is logged once");
            _logs.Lines.ShouldNotContain(line => line.Contains(KEY, StringComparison.Ordinal));
        }

        [Test]
        public async Task Poll_WhenTheCauseChangesFrom402To401_ShouldKeepDownSinceAndFollowTheCause()
        {
            await AddAsync("or-health-cause");
            _fake.OutOfCredit();
            await Poller.PollOnceAsync(CancellationToken.None);
            var firstFailure = Clock.GetUtcNow();
            Clock.Advance(TimeSpan.FromMinutes(2));

            _fake.KeyRefused();
            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-cause").ShouldBe(new ModelHealthStatus(ModelHealthState.Down, firstFailure, ModelDownCause.KeyRefused));
            (await CardAsync("or-health-cause")).GetProperty("healthLabel").GetString().ShouldBe("OpenRouter refused the key for 2 min");
        }

        [Test]
        public async Task Poll_WhenTheAnswerHasExtraFieldsAndARateLimit_ShouldNotBeMalformed()
        {
            await AddAsync("or-health-extra");
            _key.AnswerWith("{\"data\":{\"label\":\"x\",\"limit\":10,\"limit_remaining\":2.5,\"usage\":7.5,\"is_free_tier\":false,\"future\":{\"a\":[1]}},\"rate_limit\":{\"requests\":-1,\"interval\":\"10s\"}}");

            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf("or-health-extra").State.ShouldBe(ModelHealthState.Up);
            Poller.OpenRouterKey.ShouldBe(new OpenRouterKeyCheck(true, 2.5m));
        }

        [Test]
        public async Task Poll_WhenASelfHostedModelIsDownAndOpenRouterUp_ShouldKeepThemIndependent()
        {
            await AddAsync("or-health-indep");
            _llama.Down(TranslationTestModels.GEMMA_HOST);

            await Poller.PollOnceAsync(CancellationToken.None);

            Poller.StatusOf(TranslationTestModels.GEMMA).State.ShouldBe(ModelHealthState.Down);
            Poller.StatusOf(TranslationTestModels.GEMMA).Cause.ShouldBe(ModelDownCause.Unreachable);
            Poller.StatusOf("or-health-indep").State.ShouldBe(ModelHealthState.Up);
            _fake.Requests.ShouldNotContain(request => request.Path == "/health");
        }

        private async Task AddAsync(string id)
        {
            await Seed.AddAsync(id, "acme/" + id, createdAt: Clock.GetUtcNow());
            _seeded.Add(id);
        }

        private List<(HttpMethod Method, string Path, string? Authorization, JsonElement? Body)> KeyRequests()
            => [.. _fake.Requests.Where(request => request.Path == "/api/v1/key")];

        private async Task<JsonElement> EntryAsync(string id)
            => (await Client.GetFromJsonAsync<JsonElement>(VIEW_URL)).GetProperty("openRouterModels").EnumerateArray().Single(entry => entry.GetProperty("id").GetString() == id);

        private async Task<string?> CreditLeftAsync(string id) => (await EntryAsync(id)).GetProperty("creditLeft").GetString();

        private async Task<JsonElement> CardAsync(string id)
            => (await Client.GetFromJsonAsync<JsonElement>(VIEW_URL)).GetProperty("models").EnumerateArray().Single(card => card.GetProperty("id").GetString() == id);
    }

    [TestFixture]
    [CancelAfter(60000)]
    public class WithoutAKey : ApiTestFixture
    {
        private readonly FakeLlamaServer _llama = new();
        private readonly FakeOpenRouter _fake = new();

        protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

        protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
        {
            [TranslationHttp.CLIENT_NAME] = _llama,
            [OpenRouterHttp.CLIENT_NAME] = _fake,
        };

        [OneTimeTearDown]
        public void DisposeHandlers()
        {
            _fake.Dispose();
            _llama.Dispose();
        }

        [Test]
        public async Task Poll_WhenNoKey_ShouldMarkNoKeyWithoutACall()
        {
            var poller = Factory.Services.GetRequiredService<ModelHealthPoller>();
            await new HostedModelRowSeed(Factory.Services).AddAsync("or-health-nokey", "acme/nokey", createdAt: Clock.GetUtcNow());
            await poller.PollOnceAsync(CancellationToken.None);

            poller.StatusOf("or-health-nokey").State.ShouldBe(ModelHealthState.Down);
            poller.StatusOf("or-health-nokey").Cause.ShouldBe(ModelDownCause.NoKey);
            poller.OpenRouterKey.ShouldBe(OpenRouterKeyCheck.NotChecked);
            _fake.Requests.ShouldBeEmpty();
        }
    }

    // Stopping while a key check is in flight returns promptly: the poll sees its cancellation, and StopAsync waits for it.
    [TestFixture]
    [CancelAfter(60000)]
    public class Shutdown : ApiTestFixture
    {
        private readonly FakeLlamaServer _llama = new();
        private readonly UnwindingHealthHandler _handler = new();

        protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config()) { [OpenRouterSettings.CONFIG_KEY] = KEY };

        protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
        {
            [TranslationHttp.CLIENT_NAME] = _llama,
            [OpenRouterHttp.CLIENT_NAME] = _handler,
        };

        [OneTimeTearDown]
        public void DisposeHandlers()
        {
            _handler.ReleaseUnwind();
            _handler.Dispose();
            _llama.Dispose();
        }

        [Test]
        public async Task StopAsync_WhenAKeyCheckIsInFlight_ShouldCancelItAndWaitForThePoll()
        {
            var poller = Factory.Services.GetRequiredService<ModelHealthPoller>();
            await new HostedModelRowSeed(Factory.Services).AddAsync("or-health-stop", "acme/stop", createdAt: Clock.GetUtcNow());
            var poll = poller.PollOnceAsync(CancellationToken.None);
            await Bounded.AwaitAsync(_handler.Arrived, "The key check arriving");

            var stopping = poller.StopAsync(CancellationToken.None);
            await Bounded.AwaitAsync(_handler.Cancelled, "The key check seeing its cancellation");
            stopping.IsCompleted.ShouldBeFalse("StopAsync returned while the key check was still unwinding");
            _handler.ReleaseUnwind();
            await Bounded.AwaitAsync(stopping, "StopAsync after the key check unwound");

            _handler.Unwound.ShouldBeTrue();
            await Should.ThrowAsync<OperationCanceledException>(async () => await Bounded.AwaitAsync(poll, "The cancelled poll"));
        }
    }
}
