using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// The model name is checked against OpenRouter's list before anything is stored (SW-1261 C4 checks 11 and 12, D16).
[TestFixture]
[CancelAfter(60000)]
public class HostedModelCheckTests : TranslationSettingsFixture
{
    private const string UNREACHABLE = "Couldn't reach OpenRouter to check the model. Try again in a minute.";
    private readonly ScriptedModelList _scripted = new();

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test";
            return config;
        }
    }

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { [OpenRouterHttp.CLIENT_NAME] = _scripted };

    [SetUp]
    public void Reset() => _scripted.Reset();

    [OneTimeTearDown]
    public void DisposeHandler() => _scripted.Dispose();

    [Test]
    public async Task Add_WhenOpenRouterDoesNotListIt_ShouldRefuse()
    {
        _scripted.Answer(HttpStatusCode.OK, """{"data":[{"id":"openai/gpt-4.1-nano"}]}""");

        (await RefusedAsync("google/gemini-2.5-flash-lite")).ShouldBe("OpenRouter has no model called google/gemini-2.5-flash-lite.");
    }

    [Test]
    public async Task Add_WhenListedWithOtherCapitals_ShouldRefuseBecauseTheComparisonIsOrdinal()
    {
        _scripted.Answer(HttpStatusCode.OK, """{"data":[{"id":"Google/Gemini-2.5-Flash-Lite"}]}""");

        (await RefusedAsync("google/gemini-2.5-flash-lite")).ShouldBe("OpenRouter has no model called google/gemini-2.5-flash-lite.");
    }

    [Test]
    public async Task Add_WhenOpenRouterIsDown_ShouldRefuseAndWriteNothing()
    {
        _scripted.Answer(HttpStatusCode.ServiceUnavailable, "");

        (await RefusedAsync("google/gemini-2.5-flash-lite")).ShouldBe(UNREACHABLE);
    }

    [Test]
    public async Task Add_WhenOpenRouterHangs_ShouldRefuseAfterFiveSeconds()
    {
        _scripted.Hang();
        var rows = await RowCountAsync();
        var call = AddAsync("google/gemini-2.5-flash-lite");
        await WithinAsync(_scripted.Arrived);

        Clock.Advance(TimeSpan.FromSeconds(5));
        using var response = await WithinAsync(call);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(response)).ShouldBe(UNREACHABLE);
        (await RowCountAsync()).ShouldBe(rows);
    }

    [Test]
    public async Task Add_WhenOpenRouterAnswersBadJson_ShouldRefuseAsUnreachable()
    {
        _scripted.Answer(HttpStatusCode.OK, "<html>not json</html>");
        (await RefusedAsync("google/gemini-2.5-flash-lite")).ShouldBe(UNREACHABLE);
    }

    [TestCase("""{"data":null}""")]
    [TestCase("""{}""")]
    [TestCase("""[]""")]
    [TestCase("""{"data":[{}]}""")]
    [TestCase("""{"data":[{"id":5}]}""")]
    public async Task Add_WhenOpenRouterAnswersNoDataList_ShouldRefuseAsUnreachable(string json)
    {
        _scripted.Answer(HttpStatusCode.OK, json);
        (await RefusedAsync("google/gemini-2.5-flash-lite")).ShouldBe(UNREACHABLE);
    }

    [Test]
    public async Task Add_WhenChecked_ShouldSendTheBearerKey()
    {
        _scripted.Answer(HttpStatusCode.OK, """{"data":[{"id":"google/gemini-2.5-flash-lite"}]}""");

        using var response = await AddAsync("google/gemini-2.5-flash-lite");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        _scripted.Authorizations.ShouldBe(["Bearer sk-or-v1-test"]);
    }

    [Test]
    public async Task Add_WhenListed_ShouldStoreTheTrimmedOrderedValues()
    {
        _scripted.Answer(HttpStatusCode.OK, """{"data":[{"id":"openai/gpt-4.1-nano"}]}""");

        await HostedModelSeed.AddAsync(Client, "  openai/gpt-4.1-nano ", "  Nano  ", ["th", "en", "th"]);

        _scripted.Calls.ShouldBe(["GET /api/v1/models"]);
        _scripted.Authorizations.ShouldBe(["Bearer sk-or-v1-test"]);

        using var scope = Factory.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<AppDbContext>().TranslationHostedModels.AsNoTracking().SingleAsync(row => row.RemoteModel == "openai/gpt-4.1-nano");
        row.RemoteModel.ShouldBe("openai/gpt-4.1-nano");
        row.DisplayName.ShouldBe("Nano");
        JsonSerializer.Deserialize<string[]>(row.LanguagesJson).ShouldBe(["en", "th"]);
    }

    [Test]
    public async Task ExistsAsync_WhenTheCallerCancels_ShouldThrowCancellationNotRefuse()
    {
        _scripted.Hang();
        var check = Factory.Services.GetRequiredService<OpenRouterModelCheck>();
        using var cancel = new CancellationTokenSource();
        var call = check.ExistsAsync("google/gemini-2.5-flash-lite", cancel.Token);
        await WithinAsync(_scripted.Arrived);

        await cancel.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(() => WithinAsync(call));
    }

    private async Task<string?> RefusedAsync(string model)
    {
        var rows = await RowCountAsync();
        using var response = await AddAsync(model);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await RowCountAsync()).ShouldBe(rows);
        return await ErrorAsync(response);
    }

    private Task<HttpResponseMessage> AddAsync(string model) => Client.PostAsJsonAsync($"{BASE}/models", new
    {
        remoteModel = model,
        displayName = "Model",
        languages = new[] { "en", "th" },
        timeoutMs = 3000,
        parallel = 8,
        denyDataCollection = true,
        reasoningOff = true,
    });

    private async Task<int> RowCountAsync()
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().TranslationHostedModels.CountAsync();
    }

    private static async Task<T> WithinAsync<T>(Task<T> task)
    {
        var finished = await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(20)));
        return finished == task ? await task : throw new TimeoutException("The call did not finish in 20 s.");
    }

    private static async Task WithinAsync(Task task)
    {
        var finished = await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(20)));
        if (finished != task)
        {
            throw new TimeoutException("The call did not arrive in 20 s.");
        }
    }

    // Answers /models as scripted, or hangs until the request is cancelled. It records the Authorization header of each call.
    private sealed class ScriptedModelList : HttpMessageHandler
    {
        private readonly Lock _gate = new();
        private readonly List<string?> _authorizations = [];
        private readonly List<string> _calls = [];
        private (HttpStatusCode Status, string Body) _answer = (HttpStatusCode.OK, """{"data":[]}""");
        private bool _hang;
        private TaskCompletionSource _arrived = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task Arrived
        {
            get
            {
                lock (_gate)
                {
                    return _arrived.Task;
                }
            }
        }

        public IReadOnlyList<string?> Authorizations
        {
            get
            {
                lock (_gate)
                {
                    return [.. _authorizations];
                }
            }
        }

        public IReadOnlyList<string> Calls
        {
            get
            {
                lock (_gate)
                {
                    return [.. _calls];
                }
            }
        }

        public void Answer(HttpStatusCode status, string body)
        {
            lock (_gate)
            {
                _answer = (status, body);
            }
        }

        public void Hang()
        {
            lock (_gate)
            {
                _hang = true;
            }
        }

        public void Reset()
        {
            lock (_gate)
            {
                _answer = (HttpStatusCode.OK, """{"data":[]}""");
                _hang = false;
                _authorizations.Clear();
                _calls.Clear();
                _arrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
            }
        }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            bool hang;
            (HttpStatusCode Status, string Body) answer;
            lock (_gate)
            {
                _authorizations.Add(request.Headers.Authorization?.ToString());
                _calls.Add($"{request.Method} {request.RequestUri?.AbsolutePath}");
                hang = _hang;
                answer = _answer;
                _arrived.TrySetResult();
            }
            if (hang)
            {
                await Task.Delay(Timeout.Infinite, cancellationToken);
            }
            return new HttpResponseMessage(answer.Status) { Content = new StringContent(answer.Body, Encoding.UTF8, "application/json") };
        }
    }
}
