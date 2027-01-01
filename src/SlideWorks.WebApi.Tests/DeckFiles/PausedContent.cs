using System.Net;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// A body that stops in the middle until the test lets it go, and declares no length. The first part is larger than the
// request pipe holds, so ReachedAsync completes only once the server is reading the body.
public sealed class PausedContent : HttpContent
{
    private const int FIRST = 256 * 1024;

    private const string MIDDLE = "middle";

    private readonly Gate _gate = new();

    public PausedContent() => _gate.Arm(MIDDLE);

    public Task ReachedAsync() => _gate.EnteredAsync(TimeSpan.FromSeconds(20));

    public void Release() => _gate.Release();

    protected override async Task SerializeToStreamAsync(Stream stream, TransportContext? context)
    {
        await stream.WriteAsync(new byte[FIRST]);
        await stream.FlushAsync();
        await _gate.PassAsync(MIDDLE);
        await stream.WriteAsync(new byte[1]);
    }

    protected override bool TryComputeLength(out long length)
    {
        length = 0;
        return false;
    }
}
