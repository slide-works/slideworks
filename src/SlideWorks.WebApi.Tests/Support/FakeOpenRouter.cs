using System.Net;
using System.Text;
using System.Text.Json;

namespace SlideWorks.WebApi.Tests.Support;

// Stands in for OpenRouter at the HTTP boundary (SW-1261 C9): the primary handler of the app's named openrouter client.
// It matches on path whatever the host, serves GET /api/v1/key, GET /api/v1/models and POST /api/v1/chat/completions, and
// answers 404 for anything else. It never makes a network call.
//
// - /key and a chat call answer 401 without "Authorization: Bearer <non-empty>". /models answers without auth too.
// - /key: unscripted, 200 with limit_remaining null (no limit). Key(...) scripts the numbers, KeyRefused() answers 401,
//   OutOfCredit() 402 and Down() 503. KeyRefused, OutOfCredit and Down apply to chat calls as well. Up() clears all three.
// - /models: the default list unless Models(ids) scripts one; ModelsDown() answers 503.
// - Chat: 400 when the body has no model. Answer(remoteModel, ...) scripts that model's reply and usage. Unscripted, the
//   content is "{last non-empty line of the last message} [{target}]" with usage 10/10, where the target is the words
//   after "into ", up to a comma, on the last line above the text that has them (FakeLlamaServer's Hy-MT2 rule), so a text
//   that itself says "into " can't be mistaken for it. A prompt with the text between <caption> tags (OpenRouterAdapter)
//   echoes the text inside them, as {"translation": "..."}. A body without either shape gets 400.
// - Hold(remoteModel) holds every later chat call for that model until Release. There is no real delay: a held call waits
//   on a TaskCompletionSource and ends early only when its own cancellation token fires. WhenHeld completes once a call is
//   waiting, so a test steps the clock only after the call arrived (as FakeLlamaServer does).
// - Requests records every request in arrival order the moment it enters the handler (its body is filled in once read), so
//   a held or slow one is already there. The key is never
//   stored anywhere but the recorded Authorization header, which is the double's whole point.
// - Reset forgets every script, hold and request, and lets any held call go.
// TestAppFactory gives each host its own instance; AcceptanceApp.OpenRouter is the one instance of the acceptance run.
public sealed class FakeOpenRouter : HttpMessageHandler
{
    public const int UNSCRIPTED_TOKENS = 10;

    public static readonly IReadOnlyList<string> DefaultModels =
    [
        "google/gemini-2.5-flash-lite",
        "openai/gpt-4.1-nano",
        "anthropic/claude-haiku-5.5",
        "mistralai/mistral-small-3.2-24b-instruct",
        "google/gemini-3.1-flash-lite",
    ];

    private const string KEY_PATH = "/api/v1/key";
    private const string MODELS_PATH = "/api/v1/models";
    private const string CHAT_PATH = "/api/v1/chat/completions";
    private const string TARGET_MARKER = "into ";
    private const string CAPTION_OPEN = "<caption>";
    private const string CAPTION_CLOSE = "</caption>";

    private readonly Lock _gate = new();
    private readonly List<Received> _requests = [];
    private readonly Dictionary<string, ModelScript> _models = new(StringComparer.Ordinal);
    private (decimal? LimitRemaining, decimal? Limit) _key = (null, null);
    private Failure _failure = Failure.None;
    private IReadOnlyList<string> _modelList = DefaultModels;
    private bool _modelsDown;

    private enum Failure
    {
        None,
        KeyRefused,
        OutOfCredit,
        Down,
    }

    // Every request received, in order.
    public IReadOnlyList<(HttpMethod Method, string Path, string? Authorization, JsonElement? Body)> Requests
    {
        get
        {
            lock (_gate)
            {
                return [.. _requests.Select(request => (request.Method, request.Path, request.Authorization, request.Body))];
            }
        }
    }

    public void Key(decimal? limitRemaining, decimal? limit = null)
    {
        lock (_gate)
        {
            _key = (limitRemaining, limit);
        }
    }

    public void KeyRefused() => SetFailure(Failure.KeyRefused);

    public void OutOfCredit() => SetFailure(Failure.OutOfCredit);

    public void Down() => SetFailure(Failure.Down);

    // Puts a refused, out-of-credit or down OpenRouter back up.
    public void Up() => SetFailure(Failure.None);

    public void Models(params string[] ids)
    {
        lock (_gate)
        {
            _modelList = [.. ids];
            _modelsDown = false;
        }
    }

    public void ModelsDown()
    {
        lock (_gate)
        {
            _modelsDown = true;
        }
    }

    public void Answer(string remoteModel, string text, int promptTokens, int completionTokens)
    {
        lock (_gate)
        {
            ScriptOf(remoteModel).Answer = (text, promptTokens, completionTokens);
        }
    }

    public void Hold(string remoteModel)
    {
        lock (_gate)
        {
            var script = ScriptOf(remoteModel);
            script.Released ??= NewSignal();
            if (script.Arrived.Task.IsCompleted)
            {
                script.Arrived = NewSignal();
            }
        }
    }

    public void Release(string remoteModel)
    {
        lock (_gate)
        {
            var script = ScriptOf(remoteModel);
            script.Released?.TrySetResult();
            script.Released = null;
        }
    }

    // Completes once a chat call for the model is waiting on a Hold.
    public Task WhenHeld(string remoteModel)
    {
        lock (_gate)
        {
            return ScriptOf(remoteModel).Arrived.Task;
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            foreach (var script in _models.Values)
            {
                script.Released?.TrySetResult();
            }
            _models.Clear();
            _requests.Clear();
            _key = (null, null);
            _failure = Failure.None;
            _modelList = DefaultModels;
            _modelsDown = false;
        }
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var path = request.RequestUri?.AbsolutePath ?? "";
        var authorization = request.Headers.Authorization?.ToString();
        var hasBearer = request.Headers.Authorization is { Scheme: "Bearer", Parameter: { Length: > 0 } parameter } && !string.IsNullOrWhiteSpace(parameter);
        var isKey = request.Method == HttpMethod.Get && path == KEY_PATH;
        var isModels = request.Method == HttpMethod.Get && path == MODELS_PATH;
        var isChat = request.Method == HttpMethod.Post && path == CHAT_PATH;
        // Recorded on entry, in arrival order, before any await: a slow body read can't move it or lose it.
        var received = new Received(request.Method, path, authorization);
        lock (_gate)
        {
            _requests.Add(received);
        }
        JsonElement? body = null;
        if (isChat)
        {
            var json = request.Content == null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
            body = TryParse(json);
        }
        var remoteModel = body is { ValueKind: JsonValueKind.Object } chat && chat.TryGetProperty("model", out var model) && model.ValueKind == JsonValueKind.String && model.GetString() is { Length: > 0 } name
            ? name
            : null;
        Task? released = null;
        lock (_gate)
        {
            received.Body = body;
            if (isChat && remoteModel != null)
            {
                var script = ScriptOf(remoteModel);
                released = script.Released?.Task;
                if (released != null)
                {
                    script.Arrived.TrySetResult();
                }
            }
        }
        if (released != null)
        {
            await HeldUntil(released, cancellationToken);
        }
        if (isModels)
        {
            return Models();
        }
        if (isKey)
        {
            return hasBearer ? KeyAnswer() : Unauthorized();
        }
        if (isChat)
        {
            return hasBearer ? Chat(remoteModel, body) : Unauthorized();
        }
        return new HttpResponseMessage(HttpStatusCode.NotFound);
    }

    private static async Task HeldUntil(Task released, CancellationToken cancellationToken)
    {
        var cancelled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using (cancellationToken.Register(() => cancelled.TrySetCanceled(cancellationToken)))
        {
            await await Task.WhenAny(released, cancelled.Task);
        }
    }

    private HttpResponseMessage Models()
    {
        lock (_gate)
        {
            return _modelsDown
                ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
                : Json(HttpStatusCode.OK, new { data = _modelList.Select(id => new { id, name = id }) });
        }
    }

    private HttpResponseMessage KeyAnswer()
    {
        lock (_gate)
        {
            if (FailureResponse() is { } failed)
            {
                return failed;
            }
            return Json(HttpStatusCode.OK, new
            {
                data = new { label = "test", limit = _key.Limit, limit_remaining = _key.LimitRemaining, usage = 0, is_free_tier = false },
            });
        }
    }

    private HttpResponseMessage Chat(string? remoteModel, JsonElement? body)
    {
        (string Text, int PromptTokens, int CompletionTokens)? answer = null;
        lock (_gate)
        {
            if (FailureResponse() is { } failed)
            {
                return failed;
            }
            if (remoteModel != null && _models.TryGetValue(remoteModel, out var script))
            {
                answer = script.Answer;
            }
        }
        if (remoteModel == null)
        {
            return Json(HttpStatusCode.BadRequest, new { error = new { message = "FakeOpenRouter: the chat body has no model", code = 400 } });
        }
        if (answer is { } scripted)
        {
            return CompletionOf(scripted.Text, scripted.PromptTokens, scripted.CompletionTokens);
        }
        return body is { } chat && EchoOf(chat) is { } echo
            ? CompletionOf(echo, UNSCRIPTED_TOKENS, UNSCRIPTED_TOKENS)
            : Json(HttpStatusCode.BadRequest, new { error = new { message = "FakeOpenRouter: no text and target language in the chat body", code = 400 } });
    }

    // The scripted refusal for /key and chat, or null when OpenRouter is up. Call under the gate.
    private HttpResponseMessage? FailureResponse() => _failure switch
    {
        Failure.KeyRefused => Json(HttpStatusCode.Unauthorized, new { error = new { message = "User not found.", code = 401 } }),
        Failure.OutOfCredit => Json(HttpStatusCode.PaymentRequired, new { error = new { message = "Insufficient credits.", code = 402 } }),
        Failure.Down => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable),
        _ => null,
    };

    // "{text} [{target}]" from the last message, or null when the body has neither shape. A prompt with the caption between
    // <caption> tags (OpenRouterAdapter) takes the text from inside them and gets it back as {"translation": "..."}; any
    // other prompt takes the last line and gets plain text.
    private static string? EchoOf(JsonElement chat)
    {
        if (!chat.TryGetProperty("messages", out var messages) || messages.ValueKind != JsonValueKind.Array || messages.GetArrayLength() == 0)
        {
            return null;
        }
        var last = messages[messages.GetArrayLength() - 1];
        if (last.ValueKind != JsonValueKind.Object || !last.TryGetProperty("content", out var prompt) || prompt.ValueKind != JsonValueKind.String)
        {
            return null;
        }
        var content = prompt.GetString()!;
        var open = content.LastIndexOf(CAPTION_OPEN, StringComparison.Ordinal);
        var close = content.LastIndexOf(CAPTION_CLOSE, StringComparison.Ordinal);
        var tagged = open >= 0 && close > open;
        var above = tagged ? content[..open] : content;
        var lines = above.Split('\n').Select(line => line.Trim()).Where(line => line.Length > 0).ToList();
        var text = tagged ? content[(open + CAPTION_OPEN.Length)..close].Trim() : lines.LastOrDefault();
        var target = (tagged ? lines : lines.Take(lines.Count - 1)).Select(line => line.IndexOf(TARGET_MARKER, StringComparison.Ordinal) is var at and >= 0
                ? line[(at + TARGET_MARKER.Length)..].Split(',')[0].Trim()
                : null)
            .LastOrDefault(name => !string.IsNullOrEmpty(name));
        if (string.IsNullOrEmpty(text) || target == null)
        {
            return null;
        }
        var echo = $"{text} [{target}]";
        return tagged ? JsonSerializer.Serialize(new { translation = echo }) : echo;
    }

    private void SetFailure(Failure failure)
    {
        lock (_gate)
        {
            _failure = failure;
        }
    }

    private static HttpResponseMessage Unauthorized() =>
        Json(HttpStatusCode.Unauthorized, new { error = new { message = "No cookie auth credentials found", code = 401 } });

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

    private ModelScript ScriptOf(string remoteModel)
    {
        if (!_models.TryGetValue(remoteModel, out var script))
        {
            script = new ModelScript();
            _models[remoteModel] = script;
        }
        return script;
    }

    private sealed record Received(HttpMethod Method, string Path, string? Authorization)
    {
        public JsonElement? Body { get; set; }
    }

    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    private sealed class ModelScript
    {
        public (string Text, int PromptTokens, int CompletionTokens)? Answer { get; set; }

        // Set while the model is held; completed by Release (or Reset).
        public TaskCompletionSource? Released { get; set; }

        // Completed when a chat call starts waiting on the hold.
        public TaskCompletionSource Arrived { get; set; } = NewSignal();
    }
}
