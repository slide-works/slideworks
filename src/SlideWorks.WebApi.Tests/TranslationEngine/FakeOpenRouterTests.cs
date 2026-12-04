using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// FakeOpenRouter (SW-1261 C9) behind the app's own openrouter client, as the engine will reach it. The double is the host's
// own singleton, so each test resets it first.
[TestFixture]
public class FakeOpenRouterTests : ApiTestFixture
{
    private const string KEY_URL = "https://openrouter.ai/api/v1/key";
    private const string MODELS_URL = "https://openrouter.ai/api/v1/models";
    private const string CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
    private const string MODEL = "google/gemini-2.5-flash-lite";

    private FakeOpenRouter OpenRouter => Factory.Services.GetRequiredService<FakeOpenRouter>();

    [SetUp]
    public void ResetDouble() => OpenRouter.Reset();

    [TearDown]
    public void ResetDoubleAfter() => OpenRouter.Reset();

    [Test]
    public async Task Key_WhenUnscripted_ShouldAnswerNoLimit()
    {
        using var response = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var data = (await Body(response)).GetProperty("data");
        data.GetProperty("limit_remaining").ValueKind.ShouldBe(JsonValueKind.Null);
        data.GetProperty("limit").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Key_WhenCreditScripted_ShouldAnswerLimitRemaining()
    {
        OpenRouter.Key(8.42m, 10m);

        using var response = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));

        var data = (await Body(response)).GetProperty("data");
        data.GetProperty("limit_remaining").GetDecimal().ShouldBe(8.42m);
        data.GetProperty("limit").GetDecimal().ShouldBe(10m);
    }

    [Test]
    public async Task Key_WhenNoBearer_ShouldAnswer401()
    {
        using var none = await Http().GetAsync(KEY_URL);
        using var empty = new HttpRequestMessage(HttpMethod.Get, KEY_URL);
        empty.Headers.Authorization = new AuthenticationHeaderValue("Basic", "abc");
        using var basic = await Http().SendAsync(empty);

        none.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        basic.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Key_WhenRefused_ShouldAnswer401()
    {
        OpenRouter.KeyRefused();

        using var response = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Key_WhenOutOfCredit_ShouldAnswer402()
    {
        OpenRouter.OutOfCredit();

        using var key = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));
        using var chat = await Http().SendAsync(Chat(MODEL, "Hello, into Thai"));
        OpenRouter.Up();
        using var up = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));

        key.StatusCode.ShouldBe(HttpStatusCode.PaymentRequired);
        chat.StatusCode.ShouldBe(HttpStatusCode.PaymentRequired);
        up.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Key_WhenDown_ShouldAnswer503UntilUp()
    {
        OpenRouter.Down();

        using var down = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));
        OpenRouter.Up();
        using var up = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));

        down.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        up.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Models_WhenUnscripted_ShouldListTheDefaultModels()
    {
        using var response = await Http().GetAsync(MODELS_URL);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var ids = (await Body(response)).GetProperty("data").EnumerateArray().Select(model => model.GetProperty("id").GetString()).ToList();
        ids.ShouldBe(
        [
            "google/gemini-2.5-flash-lite",
            "openai/gpt-4.1-nano",
            "anthropic/claude-haiku-5.5",
            "mistralai/mistral-small-3.2-24b-instruct",
            "google/gemini-3.1-flash-lite",
        ]);
    }

    [Test]
    public async Task Models_WhenScripted_ShouldListThem()
    {
        OpenRouter.Models("a/b", "c/d");

        using var response = await Http().GetAsync(MODELS_URL);

        (await Body(response)).GetProperty("data").EnumerateArray().Select(model => model.GetProperty("id").GetString()).ShouldBe(["a/b", "c/d"]);
    }

    [Test]
    public async Task Models_WhenDown_ShouldAnswer503()
    {
        OpenRouter.ModelsDown();

        using var response = await Http().GetAsync(MODELS_URL);

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
    }

    [Test]
    public async Task Chat_WhenUnscripted_ShouldEchoTextAndTarget()
    {
        var prompt = "Recent sentences:\nSee you soon.\n\nTranslate the following text into Thai, and you must ONLY output the translated result:\n\nSo what happens if you miss it?";

        using var response = await Http().SendAsync(Chat(MODEL, prompt));

        (await ContentAsync(response)).ShouldBe(("So what happens if you miss it? [Thai]", 10, 10));
    }

    // The target is named on the line above the text, so text that itself says "into " is not taken for it.
    [Test]
    public async Task Chat_WhenTextSaysInto_ShouldTakeTheTargetFromTheLineAbove()
    {
        var prompt = "Translate the following text into Thai, and you must ONLY output the translated result:\n\nPut it into the box.";

        using var response = await Http().SendAsync(Chat(MODEL, prompt));

        (await ContentAsync(response)).Content.ShouldBe("Put it into the box. [Thai]");
    }

    [Test]
    public async Task Chat_WhenCaptionTagged_ShouldEchoTheTaggedTextAsJson()
    {
        var prompt = "Recent sentences:\nWe go into detail.\n\nTranslate the caption into Thai, and reply only with the JSON:\n\n<caption>\nPut it into the box\n</caption>";

        using var response = await Http().SendAsync(Chat(MODEL, prompt));

        var (content, _, _) = await ContentAsync(response);
        using var reply = JsonDocument.Parse(content.ShouldNotBeNull());
        reply.RootElement.GetProperty("translation").GetString().ShouldBe("Put it into the box [Thai]");
    }

    [Test]
    public async Task Chat_WhenAnswerScripted_ShouldReturnItWithUsage()
    {
        OpenRouter.Answer(MODEL, "สวัสดี", 21, 7);

        using var scripted = await Http().SendAsync(Chat(MODEL, "Hello, into Thai\n\nHello"));
        using var other = await Http().SendAsync(Chat("openai/gpt-4.1-nano", "Translate into Thai:\n\nHello"));

        (await ContentAsync(scripted)).ShouldBe(("สวัสดี", 21, 7));
        (await ContentAsync(other)).ShouldBe(("Hello [Thai:]", 10, 10));
    }

    [Test]
    public async Task Chat_WhenBodyHasNoModel_ShouldAnswer400()
    {
        using var noModel = await Http().SendAsync(WithKey(HttpMethod.Post, CHAT_URL, JsonContent.Create(new { messages = new[] { new { role = "user", content = "x" } } })));
        using var noShape = await Http().SendAsync(Chat(MODEL, "no target line here"));

        noModel.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        noShape.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Chat_WhenNoBearer_ShouldAnswer401()
    {
        using var response = await Http().PostAsJsonAsync(CHAT_URL, new { model = MODEL, messages = new[] { new { role = "user", content = "x" } } });

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Chat_WhenHeld_ShouldWaitUntilReleased()
    {
        OpenRouter.Hold(MODEL);

        var call = Http().SendAsync(Chat(MODEL, "Hello, into Thai\n\nHello"));
        await WithinAsync(OpenRouter.WhenHeld(MODEL));
        var answeredWhileHeld = call.IsCompleted;
        OpenRouter.Release(MODEL);
        await WithinAsync(call);

        answeredWhileHeld.ShouldBeFalse();
        using var answered = await call;
        answered.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Chat_WhenHeldCallIsCancelled_ShouldEndAtOnce()
    {
        OpenRouter.Hold(MODEL);
        using var cancel = new CancellationTokenSource();

        var call = Http().SendAsync(Chat(MODEL, "Hello, into Thai\n\nHello"), cancel.Token);
        await WithinAsync(OpenRouter.WhenHeld(MODEL));
        await cancel.CancelAsync();
        await Task.WhenAny(call, Task.Delay(TimeSpan.FromSeconds(10)));
        OpenRouter.Release(MODEL);

        call.IsCanceled.ShouldBeTrue();
    }

    [Test]
    public async Task Requests_WhenCalled_ShouldRecordPathAndAuthorization()
    {
        using var key = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));
        using var models = await Http().GetAsync(MODELS_URL);
        using var chat = await Http().SendAsync(Chat(MODEL, "Hello, into Thai\n\nHello"));
        using var other = await Http().GetAsync("https://openrouter.ai/api/v1/nothing");

        var requests = OpenRouter.Requests;
        requests.Select(request => (request.Method, request.Path, request.Authorization)).ShouldBe(
        [
            (HttpMethod.Get, "/api/v1/key", "Bearer sk-or-v1-test"),
            (HttpMethod.Get, "/api/v1/models", null),
            (HttpMethod.Post, "/api/v1/chat/completions", "Bearer sk-or-v1-test"),
            (HttpMethod.Get, "/api/v1/nothing", null),
        ]);
        requests[2].Body!.Value.GetProperty("model").GetString().ShouldBe(MODEL);
        requests[0].Body.ShouldBeNull();
        other.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // A chat call whose body is slow to read keeps its place ahead of a later /key call, and is there while it is still reading.
    [Test]
    public async Task Requests_WhenChatBodyIsSlow_ShouldKeepArrivalOrder()
    {
        using var slow = new GatedContent("{\"model\":\"" + MODEL + "\",\"messages\":[{\"role\":\"user\",\"content\":\"Hello, into Thai\\n\\nHello\"}]}");
        var chat = Http().SendAsync(WithKey(HttpMethod.Post, CHAT_URL, slow));
        await WithinAsync(slow.Reading);

        using var key = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));
        var whileReading = OpenRouter.Requests.Select(request => request.Path).ToList();
        slow.Open();
        await WithinAsync(chat);

        whileReading.ShouldBe(["/api/v1/chat/completions", "/api/v1/key"]);
        var requests = OpenRouter.Requests;
        requests.Select(request => request.Path).ShouldBe(["/api/v1/chat/completions", "/api/v1/key"]);
        requests[0].Body!.Value.GetProperty("model").GetString().ShouldBe(MODEL);
        using var answered = await chat;
        answered.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Requests_WhenPathMatches_ShouldIgnoreTheHost()
    {
        using var response = await Http().SendAsync(WithKey(HttpMethod.Get, "http://another-host.test/api/v1/key"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Reset_WhenHeld_ShouldReleaseAndForget()
    {
        OpenRouter.Answer(MODEL, "scripted", 1, 1);
        OpenRouter.KeyRefused();
        OpenRouter.Hold(MODEL);
        var held = Http().SendAsync(Chat(MODEL, "Hello, into Thai\n\nHello"));
        await WithinAsync(OpenRouter.WhenHeld(MODEL));

        OpenRouter.Reset();

        await WithinAsync(held);
        using var heldResponse = await held;
        heldResponse.StatusCode.ShouldBe(HttpStatusCode.OK);
        OpenRouter.Requests.ShouldBeEmpty();
        using var key = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));
        key.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ContentAsync(await Http().SendAsync(Chat(MODEL, "Hello, into Thai\n\nHello")))).Content.ShouldBe("Hello [Thai]");
    }

    [Test]
    public async Task Client_WhenResolvedByName_ShouldUseTheFakeInTests()
    {
        using var http = Factory.Services.GetRequiredService<IHttpClientFactory>().CreateClient(OpenRouterHttp.CLIENT_NAME);

        http.Timeout.ShouldBe(Timeout.InfiniteTimeSpan);
        using var response = await http.SendAsync(WithKey(HttpMethod.Get, KEY_URL));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        OpenRouter.Requests.ShouldHaveSingleItem().Path.ShouldBe("/api/v1/key");
    }

    // Each host has a double of its own.
    [Test]
    public async Task Hosts_WhenTwo_ShouldEachGetTheirOwnDouble()
    {
        var otherPath = TestAppFactory.NewDatabasePath();
        try
        {
            await using var other = TestAppFactory.Create(otherPath, Clock);
            var otherDouble = other.Services.GetRequiredService<FakeOpenRouter>();
            otherDouble.KeyRefused();

            using var mine = await Http().SendAsync(WithKey(HttpMethod.Get, KEY_URL));
            using var theirs = await other.Services.GetRequiredService<IHttpClientFactory>().CreateClient(OpenRouterHttp.CLIENT_NAME).SendAsync(WithKey(HttpMethod.Get, KEY_URL));

            mine.StatusCode.ShouldBe(HttpStatusCode.OK);
            theirs.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
            OpenRouter.Requests.ShouldHaveSingleItem();
            otherDouble.Requests.ShouldHaveSingleItem();
            otherDouble.ShouldNotBeSameAs(OpenRouter);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(otherPath);
        }
    }

    private HttpClient Http() => Factory.Services.GetRequiredService<IHttpClientFactory>().CreateClient(OpenRouterHttp.CLIENT_NAME);

    private static HttpRequestMessage WithKey(HttpMethod method, string url, HttpContent? content = null)
    {
        var request = new HttpRequestMessage(method, url) { Content = content };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", "sk-or-v1-test");
        return request;
    }

    private static HttpRequestMessage Chat(string model, string prompt) =>
        WithKey(HttpMethod.Post, CHAT_URL, JsonContent.Create(new { model, messages = new[] { new { role = "user", content = prompt } } }));

    private static async Task<JsonElement> Body(HttpResponseMessage response) => JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

    private static async Task<(string? Content, int PromptTokens, int CompletionTokens)> ContentAsync(HttpResponseMessage response)
    {
        using (response)
        {
            response.StatusCode.ShouldBe(HttpStatusCode.OK);
            var body = await Body(response);
            var usage = body.GetProperty("usage");
            return (body.GetProperty("choices")[0].GetProperty("message").GetProperty("content").GetString(),
                usage.GetProperty("prompt_tokens").GetInt32(), usage.GetProperty("completion_tokens").GetInt32());
        }
    }

    private static async Task WithinAsync(Task task)
    {
        if (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(10))) != task)
        {
            throw new TimeoutException("FakeOpenRouter did not get there within 10 seconds.");
        }
        await task;
    }

    // A body that reports it started being read, then waits until opened.
    private sealed class GatedContent(string json) : HttpContent
    {
        private readonly TaskCompletionSource _reading = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _open = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task Reading => _reading.Task;

        public void Open() => _open.TrySetResult();

        protected override async Task SerializeToStreamAsync(Stream stream, TransportContext? context)
        {
            _reading.TrySetResult();
            await _open.Task;
            await stream.WriteAsync(System.Text.Encoding.UTF8.GetBytes(json));
        }

        protected override bool TryComputeLength(out long length)
        {
            length = -1;
            return false;
        }
    }
}
