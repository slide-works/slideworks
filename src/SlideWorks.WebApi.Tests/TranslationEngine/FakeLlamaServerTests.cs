using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// FakeLlamaServer (SW-943 K7) behind the app's own translation-models client, as the engine will reach it. Each test
// uses hosts of its own, since the fixture shares one server.
[TestFixture]
public class FakeLlamaServerTests : ApiTestFixture
{
    private readonly FakeLlamaServer _llama = new();

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _llama,
    };

    [OneTimeTearDown]
    public void DisposeLlama() => _llama.Dispose();

    [Test]
    public async Task FakeLlamaServer_WhenScripted_ShouldServeHealthAndCompletion()
    {
        _llama.Answer("scripted.test", "สวัสดี", 21, 7);
        using var http = Models();

        using var health = await http.GetAsync("http://scripted.test/health");
        using var completion = await http.PostAsJsonAsync("http://scripted.test/v1/chat/completions", GemmaChat("Hello", "th"));

        health.StatusCode.ShouldBe(HttpStatusCode.OK);
        completion.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = JsonDocument.Parse(await completion.Content.ReadAsStringAsync()).RootElement;
        body.GetProperty("choices")[0].GetProperty("message").GetProperty("content").GetString().ShouldBe("สวัสดี");
        (body.GetProperty("usage").GetProperty("prompt_tokens").GetInt32(), body.GetProperty("usage").GetProperty("completion_tokens").GetInt32()).ShouldBe((21, 7));
        _llama.RequestsTo("scripted.test").ShouldHaveSingleItem().GetProperty("messages")[0].GetProperty("content").GetString().ShouldBe("Hello");
    }

    [Test]
    public async Task FakeLlamaServer_WhenUnscripted_ShouldEchoTextAndTarget()
    {
        using var http = Models();

        var gemma = await ContentAsync(await http.PostAsJsonAsync($"http://{TranslationTestModels.GEMMA_HOST}/v1/chat/completions", GemmaChat("So what happens if you miss it?", "th")));
        var hy = await ContentAsync(await http.PostAsJsonAsync($"http://{TranslationTestModels.HY_HOST}/v1/chat/completions", HyChat("Put it into the box.")));

        gemma.ShouldBe(("So what happens if you miss it? [th]", 10, 10));
        hy.ShouldBe(("Put it into the box. [Thai]", 10, 10));
    }

    // D24: a real llama-server ignores codes sent as typed content parts and answers for en-GB; the fake does the same.
    [Test]
    public async Task FakeLlamaServer_WhenGemmaCodesAreNotInChatTemplateKwargs_ShouldAnswerForDefaultEnglish()
    {
        using var http = Models();
        var typedParts = new { messages = new[] { new { role = "user", content = new[] { new { type = "text", source_lang_code = "en", target_lang_code = "th", text = "Hello" } } } } };
        var noKwargs = new { messages = new[] { new { role = "user", content = "Hello" } }, chat_template_kwargs = new { } };

        var parts = await ContentAsync(await http.PostAsJsonAsync($"http://{TranslationTestModels.GEMMA_HOST}/v1/chat/completions", typedParts));
        var empty = await ContentAsync(await http.PostAsJsonAsync($"http://{TranslationTestModels.GEMMA_HOST}/v1/chat/completions", noKwargs));

        parts.Content.ShouldBe("Hello [en-GB]");
        empty.Content.ShouldBe("Hello [en-GB]");
    }

    [Test]
    public async Task FakeLlamaServer_WhenDown_ShouldFailHealthAndCompletion()
    {
        _llama.Down("down.test");
        using var http = Models();

        using var health = await http.GetAsync("http://down.test/health");
        using var completion = await http.PostAsJsonAsync("http://down.test/v1/chat/completions", GemmaChat("Hello", "th"));

        health.IsSuccessStatusCode.ShouldBeFalse();
        completion.IsSuccessStatusCode.ShouldBeFalse();
    }

    [Test]
    public async Task FakeLlamaServer_WhenHeld_ShouldAnswerOnlyAfterRelease()
    {
        _llama.Hold("held.test");
        using var http = Models();

        var completion = http.PostAsJsonAsync("http://held.test/v1/chat/completions", GemmaChat("Hello", "th"));
        await WithinAsync(_llama.WhenHeld("held.test"));
        var answeredWhileHeld = completion.IsCompleted;
        _llama.Release("held.test");
        await WithinAsync(completion);

        answeredWhileHeld.ShouldBeFalse();
        using var answered = await completion;
        answered.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task FakeLlamaServer_WhenHeldHealthIsCancelled_ShouldEndWithCancellation()
    {
        _llama.Hold("held-health.test");
        using var http = Models();
        using var cancel = new CancellationTokenSource();

        var health = http.GetAsync("http://held-health.test/health", cancel.Token);
        await WithinAsync(_llama.WhenHeld("held-health.test"));
        await cancel.CancelAsync();

        await Task.WhenAny(health, Task.Delay(TimeSpan.FromSeconds(10)));
        _llama.Release("held-health.test");

        health.IsCanceled.ShouldBeTrue();
    }

    [Test]
    public async Task FakeLlamaServer_WhenReset_ShouldForgetScripts()
    {
        var llama = new FakeLlamaServer();
        using var http = new HttpClient(llama);
        llama.Answer("reset.test", "scripted", 1, 1);
        llama.Down("reset-down.test");
        llama.Hold("reset-held.test");
        await (await http.PostAsJsonAsync("http://reset.test/v1/chat/completions", GemmaChat("Hello", "th"))).Content.ReadAsStringAsync();

        llama.Reset();

        llama.Requests.ShouldBeEmpty();
        (await ContentAsync(await http.PostAsJsonAsync("http://reset.test/v1/chat/completions", GemmaChat("Hello", "th")))).ShouldBe(("Hello [th]", 10, 10));
        using var health = await http.GetAsync("http://reset-down.test/health");
        health.StatusCode.ShouldBe(HttpStatusCode.OK);
        var held = http.GetAsync("http://reset-held.test/health");
        await WithinAsync(held);
        (await held).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private HttpClient Models() => Factory.Services.GetRequiredService<IHttpClientFactory>().CreateClient(TranslationHttp.CLIENT_NAME);

    // The TranslateGemma shape (D24): the text as the content and both codes in chat_template_kwargs, nothing else.
    private static object GemmaChat(string text, string to) => new
    {
        messages = new[] { new { role = "user", content = text } },
        chat_template_kwargs = new { source_lang_code = "en", target_lang_code = to },
    };

    // The HyMt2 shape (the mockup's prompt): context, the glossary line, the line naming the target, then the sentence.
    private static object HyChat(string text) => new
    {
        messages = new[]
        {
            new
            {
                role = "user",
                content = "Next we look at the release train. The train leaves every Tuesday.\n\n"
                    + "Using the information above, and translating\nrelease train as ขบวนรีลีส,\n"
                    + "translate the following segment into Thai,\nwithout additional explanation.\n\n" + text,
            },
        },
    };

    private static async Task<(string? Content, int PromptTokens, int CompletionTokens)> ContentAsync(HttpResponseMessage response)
    {
        using (response)
        {
            response.StatusCode.ShouldBe(HttpStatusCode.OK);
            var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
            var usage = body.GetProperty("usage");
            return (body.GetProperty("choices")[0].GetProperty("message").GetProperty("content").GetString(),
                usage.GetProperty("prompt_tokens").GetInt32(), usage.GetProperty("completion_tokens").GetInt32());
        }
    }

    private static async Task WithinAsync(Task task)
    {
        if (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(10))) != task)
        {
            throw new TimeoutException("FakeLlamaServer did not get there within 10 seconds.");
        }
        await task;
    }
}
