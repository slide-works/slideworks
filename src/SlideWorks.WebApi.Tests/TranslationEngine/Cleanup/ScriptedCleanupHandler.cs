using System.Net;
using System.Text;
using System.Text.Json;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Cleanup;

// A stand-in for the cleanup llama-server at the HTTP boundary: answers each completion with the scripted reply, records the
// bodies, and can hold a request until Release (ending early only when its own token fires) or refuse the connection.
public sealed class ScriptedCleanupHandler : HttpMessageHandler
{
    private readonly Lock _gate = new();
    private readonly List<JsonElement> _bodies = [];
    private readonly TaskCompletionSource _arrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private TaskCompletionSource? _released;

    public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;

    // The raw HTTP body of the reply; null builds a chat completion around Content.
    public string? RawReply { get; set; }

    public string Content { get; set; } = "{\"text\":\"\"}";

    public bool Refuse { get; set; }

    public IReadOnlyList<JsonElement> Bodies
    {
        get
        {
            lock (_gate)
            {
                return [.. _bodies];
            }
        }
    }

    public Task WhenArrived => _arrived.Task;

    public void Hold() => _released = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

    public void Release() => _released?.TrySetResult();

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var json = await request.Content!.ReadAsStringAsync(cancellationToken);
        lock (_gate)
        {
            _bodies.Add(JsonDocument.Parse(json).RootElement.Clone());
        }
        _arrived.TrySetResult();
        if (Refuse)
        {
            throw new HttpRequestException("connection refused");
        }
        if (_released is { } released)
        {
            var cancelled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            await using (cancellationToken.Register(() => cancelled.TrySetCanceled(cancellationToken)))
            {
                await await Task.WhenAny(released.Task, cancelled.Task);
            }
        }
        var reply = RawReply ?? JsonSerializer.Serialize(new { choices = new[] { new { message = new { role = "assistant", content = Content } } } });
        return new HttpResponseMessage(Status) { Content = new StringContent(reply, Encoding.UTF8, "application/json") };
    }
}
