using System.Net;
using System.Net.Http.Headers;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// A JSON body that is sent only when the test says so.
public sealed class HeldContent : HttpContent
{
    private readonly TaskCompletionSource _asked = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public HeldContent() => Headers.ContentType = new MediaTypeHeaderValue(ScimClient.MEDIA_TYPE);

    // Completes when the client starts sending the body.
    public Task Asked => _asked.Task;

    public bool IsReleased => _release.Task.IsCompleted;

    public void Release() => _release.SetResult();

    protected override async Task SerializeToStreamAsync(Stream stream, TransportContext? context)
    {
        _asked.SetResult();
        await _release.Task;
        await stream.WriteAsync("{}"u8.ToArray());
    }

    protected override bool TryComputeLength(out long length)
    {
        length = 2;
        return true;
    }
}
