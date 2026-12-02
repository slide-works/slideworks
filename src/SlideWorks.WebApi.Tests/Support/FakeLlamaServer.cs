using System.Net;
using System.Text;
using System.Text.Json;

namespace SlideWorks.WebApi.Tests.Support;

// Stands in for every llama-server at the HTTP boundary (SW-943 K7): the primary handler of the app's translation-models
// client, scripted per host (the Endpoint's host name, such as llm-hymt2.test). It serves GET /health and
// POST /v1/chat/completions, and 404 for anything else.
//
// - An unscripted host is up: /health answers 200, and a completion's content is "{text} [{to}]" with usage 10/10,
//   where text and to are what the adapter sent. For TranslateGemma (a body with chat_template_kwargs, or a content list
//   from before D24) the text is the last message's content and the target is chat_template_kwargs.target_lang_code,
//   read the way the real server reads it: when the code is missing (kwargs absent, or the old typed content parts)
//   the target is en-GB, as llama-server defaults and answers in English, so a request that loses its codes shows in
//   the echo instead of passing; for HyMt2 (a string), the last non-empty line of the last message
//   and the words after "into ", up to a comma, on the last line above it that has them (the line that names the
//   target). A body that has neither gets 400.
// - Answer(host, ...) scripts the completion's content and usage, and puts a host that was Down back up.
// - Down(host) makes /health and completions answer 503.
// - Hold(host) holds every later request to that host, /health included, until Release(host). There is no real delay: a
//   held request waits on a TaskCompletionSource, and ends early only when its own cancellation token fires. WhenHeld
//   completes once a request is waiting, so a test steps the clock only after the request arrived.
// - Requests are the chat bodies received, in order, recorded when they arrive (so a held one is already there).
// - Reset forgets every script, hold and recorded request, and lets any held request go.
// One instance serves a whole app (and AcceptanceApp.Llama the whole acceptance run), so a test uses hosts of its own or
// calls Reset when it is done.
public sealed class FakeLlamaServer : HttpMessageHandler
{
    public const int UNSCRIPTED_TOKENS = 10;

    private const string HEALTH_PATH = "/health";
    private const string COMPLETIONS_PATH = "/v1/chat/completions";
    private const string TARGET_MARKER = "into ";
    private const string DEFAULT_TARGET = "en-GB";

    private readonly Lock _gate = new();
    private readonly Dictionary<string, HostScript> _hosts = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<(string Host, JsonElement Body)> _requests = [];

    // Every chat body received, in order.
    public IReadOnlyList<JsonElement> Requests
    {
        get
        {
            lock (_gate)
            {
                return [.. _requests.Select(request => request.Body)];
            }
        }
    }

    // The chat bodies sent to one host, in order.
    public IReadOnlyList<JsonElement> RequestsTo(string host)
    {
        lock (_gate)
        {
            return [.. _requests.Where(request => string.Equals(request.Host, host, StringComparison.OrdinalIgnoreCase)).Select(request => request.Body)];
        }
    }

    public void Answer(string host, string text, int promptTokens, int completionTokens)
    {
        lock (_gate)
        {
            var script = ScriptOf(host);
            script.Answer = (text, promptTokens, completionTokens);
            script.Down = false;
        }
    }

    public void Down(string host)
    {
        lock (_gate)
        {
            ScriptOf(host).Down = true;
        }
    }

    public void Hold(string host)
    {
        lock (_gate)
        {
            var script = ScriptOf(host);
            script.Released ??= NewSignal();
            if (script.Arrived.Task.IsCompleted)
            {
                script.Arrived = NewSignal();
            }
        }
    }

    public void Release(string host)
    {
        lock (_gate)
        {
            var script = ScriptOf(host);
            script.Released?.TrySetResult();
            script.Released = null;
        }
    }

    // Completes once a request to the host is waiting on a Hold.
    public Task WhenHeld(string host)
    {
        lock (_gate)
        {
            return ScriptOf(host).Arrived.Task;
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            foreach (var script in _hosts.Values)
            {
                script.Released?.TrySetResult();
            }
            _hosts.Clear();
            _requests.Clear();
        }
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var host = request.RequestUri?.Host ?? "";
        var path = request.RequestUri?.AbsolutePath ?? "";
        var isHealth = request.Method == HttpMethod.Get && path == HEALTH_PATH;
        var isCompletion = request.Method == HttpMethod.Post && path == COMPLETIONS_PATH;
        if (!isHealth && !isCompletion)
        {
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        }
        JsonElement? body = null;
        if (isCompletion)
        {
            var json = request.Content == null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
            body = TryParse(json);
        }
        Task? released;
        lock (_gate)
        {
            if (body is { } received)
            {
                _requests.Add((host, received));
            }
            var script = ScriptOf(host);
            released = script.Released?.Task;
            if (released != null)
            {
                script.Arrived.TrySetResult();
            }
        }
        if (released != null)
        {
            await HeldUntil(released, cancellationToken);
        }
        return isHealth ? Health(host) : Completion(host, body);
    }

    private static async Task HeldUntil(Task released, CancellationToken cancellationToken)
    {
        var cancelled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using (cancellationToken.Register(() => cancelled.TrySetCanceled(cancellationToken)))
        {
            await await Task.WhenAny(released, cancelled.Task);
        }
    }

    private HttpResponseMessage Health(string host)
    {
        lock (_gate)
        {
            return ScriptOf(host).Down
                ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
                : Json(HttpStatusCode.OK, new { status = "ok" });
        }
    }

    private HttpResponseMessage Completion(string host, JsonElement? body)
    {
        (string Text, int PromptTokens, int CompletionTokens)? answer;
        lock (_gate)
        {
            var script = ScriptOf(host);
            if (script.Down)
            {
                return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            }
            answer = script.Answer;
        }
        if (answer is { } scripted)
        {
            return CompletionOf(scripted.Text, scripted.PromptTokens, scripted.CompletionTokens);
        }
        return body is { } chat && EchoOf(chat) is { } echo
            ? CompletionOf(echo, UNSCRIPTED_TOKENS, UNSCRIPTED_TOKENS)
            : Json(HttpStatusCode.BadRequest, new { error = new { message = "FakeLlamaServer: no text and target language in the chat body" } });
    }

    // "{text} [{to}]" from what the adapter sent, or null when the body has neither shape.
    private static string? EchoOf(JsonElement chat)
    {
        if (!chat.TryGetProperty("messages", out var messages) || messages.ValueKind != JsonValueKind.Array || messages.GetArrayLength() == 0)
        {
            return null;
        }
        if (chat.TryGetProperty("chat_template_kwargs", out var kwargs) || messages[0].TryGetProperty("content", out var first) && first.ValueKind == JsonValueKind.Array)
        {
            var code = kwargs.ValueKind == JsonValueKind.Object && kwargs.TryGetProperty("target_lang_code", out var to) && to.ValueKind == JsonValueKind.String
                ? to.GetString()
                : DEFAULT_TARGET;
            return GemmaTextOf(messages) is { } gemmaText ? $"{gemmaText} [{code}]" : null;
        }
        var last = messages[messages.GetArrayLength() - 1];
        if (!last.TryGetProperty("content", out var prompt) || prompt.ValueKind != JsonValueKind.String)
        {
            return null;
        }
        var lines = prompt.GetString()!.Split('\n').Select(line => line.Trim()).Where(line => line.Length > 0).ToList();
        // The target is named above the sentence, so a sentence that itself says "into " can't be mistaken for it.
        var target = lines.Take(lines.Count - 1).Select(line => line.IndexOf(TARGET_MARKER, StringComparison.Ordinal) is var at and >= 0
                ? line[(at + TARGET_MARKER.Length)..].Split(',')[0].Trim()
                : null)
            .LastOrDefault(name => !string.IsNullOrEmpty(name));
        return lines.Count > 0 && target != null ? $"{lines[^1]} [{target}]" : null;
    }

    // The text to translate: the last message's content, a plain string.
    private static string? GemmaTextOf(JsonElement messages)
    {
        var content = messages[messages.GetArrayLength() - 1].TryGetProperty("content", out var value) ? value : default;
        if (content.ValueKind == JsonValueKind.Array && content.GetArrayLength() > 0 && content[0].TryGetProperty("text", out var part))
        {
            return part.GetString();
        }
        return content.ValueKind == JsonValueKind.String ? content.GetString() : null;
    }

    private static HttpResponseMessage CompletionOf(string text, int promptTokens, int completionTokens) =>
        Json(HttpStatusCode.OK, new
        {
            choices = new[] { new { index = 0, message = new { role = "assistant", content = text }, finish_reason = "stop" } },
            usage = new { prompt_tokens = promptTokens, completion_tokens = completionTokens, total_tokens = promptTokens + completionTokens },
        });

    private static HttpResponseMessage Json(HttpStatusCode status, object body) =>
        new(status) { Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json") };

    private static JsonElement? TryParse(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            return document.RootElement.Clone();
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private HostScript ScriptOf(string host)
    {
        if (!_hosts.TryGetValue(host, out var script))
        {
            script = new HostScript();
            _hosts[host] = script;
        }
        return script;
    }

    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    private sealed class HostScript
    {
        public (string Text, int PromptTokens, int CompletionTokens)? Answer { get; set; }

        public bool Down { get; set; }

        // Set while the host is held; completed by Release (or Reset).
        public TaskCompletionSource? Released { get; set; }

        // Completed when a request starts waiting on the hold.
        public TaskCompletionSource Arrived { get; set; } = NewSignal();
    }
}
