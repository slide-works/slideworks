using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Blobs;

// Serves its bytes up to openAfter, then holds the next read until Open() is called, so a test can look at the store while a
// put is half way through its stream. Reached completes when a read first has to wait. The wait is bounded (a store that
// never reads on fails the put instead of hanging).
public sealed class GatedStream(byte[] bytes, int openAfter) : Stream
{
    private static readonly TimeSpan Bound = TimeSpan.FromSeconds(30);

    private readonly TaskCompletionSource _reached = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _open = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _position;

    public Task Reached => _reached.Task;

    public void Open() => _open.TrySetResult();

    public override bool CanRead => true;

    public override bool CanSeek => false;

    public override bool CanWrite => false;

    public override long Length => throw new NotSupportedException();

    public override long Position
    {
        get => throw new NotSupportedException();
        set => throw new NotSupportedException();
    }

    // Stores copy with CopyToAsync; a blocking read would hold a thread at the gate.
    public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException("Read asynchronously.");

    public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        => new(Serve(buffer));

    private async Task<int> Serve(Memory<byte> buffer)
    {
        if (_position >= openAfter && !_open.Task.IsCompleted)
        {
            _reached.TrySetResult();
            await Bounded.AwaitAsync(_open.Task, "The gate", Bound);
        }
        return Take(buffer.Span);
    }

    private int Take(Span<byte> buffer)
    {
        var limit = _position < openAfter ? openAfter : bytes.Length;
        var n = Math.Min(buffer.Length, limit - _position);
        bytes.AsSpan(_position, n).CopyTo(buffer);
        _position += n;
        return n;
    }

    public override void Flush()
    {
        // Read-only: nothing to flush.
    }

    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
}
