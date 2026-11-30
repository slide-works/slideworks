using Amazon.S3.Model;

namespace SlideWorks.WebApi.Features.Blobs;

// The body of an S3 object as a stream with a Length (from the response's content length), so a download gets a
// Content-Length. It is seekable only forward: a seek reads and discards, which is all a range request needs, and a
// seek backwards throws. Disposing it disposes the GetObject response, which releases the HTTP connection.
public sealed class S3ObjectBody(GetObjectResponse response) : Stream
{
    private readonly Stream _source = response.ResponseStream;
    private long _position;
    private bool _disposed;

    public override bool CanRead => !_disposed;

    public override bool CanSeek => true;

    public override bool CanWrite => false;

    public override long Length => response.ContentLength;

    public override long Position
    {
        get => _position;
        set => _position = SkipTo(value);
    }

    public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        => ReadCountedAsync(buffer, cancellationToken);

    private async ValueTask<int> ReadCountedAsync(Memory<byte> buffer, CancellationToken cancellationToken)
    {
        var read = await _source.ReadAsync(buffer, cancellationToken);
        _position += read;
        return read;
    }

    public override int Read(byte[] buffer, int offset, int count)
    {
        var read = _source.Read(buffer, offset, count);
        _position += read;
        return read;
    }

    public override long Seek(long offset, SeekOrigin origin)
    {
        Position = origin switch
        {
            SeekOrigin.Begin => offset,
            SeekOrigin.Current => _position + offset,
            _ => Length + offset,
        };
        return _position;
    }

    private long SkipTo(long target)
    {
        if (target < _position)
        {
            throw new NotSupportedException("An S3 object body can only be read forward.");
        }

        var position = _position;
        var skip = new byte[Math.Min(target - position, 81920)];
        while (position < target)
        {
            var read = _source.Read(skip, 0, (int)Math.Min(skip.Length, target - position));
            if (read == 0)
            {
                break;
            }

            position += read;
        }

        return position;
    }

    public override void Flush()
    {
        // Read-only: nothing to flush.
    }

    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _disposed = true;
            response.Dispose();
        }
        base.Dispose(disposing);
    }
}
