using System.Net;
using System.Net.Sockets;

namespace SlideWorks.WebApi.Tests.Blobs;

// A one-bucket S3 stand-in that answers 400 to any request carrying the SDK's default checksum headers or a checksum
// trailer, as some S3-compatible services do, and accepts a plain PutObject.
public sealed class FakeS3 : IAsyncDisposable
{
    private readonly HttpListener _listener = new();
    private readonly Task _serving;
    private readonly List<string> _rejected = [];
    private readonly List<string> _stored = [];
    private readonly List<string> _authorizations = [];

    public FakeS3()
    {
        using var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        Url = new Uri($"http://127.0.0.1:{port}/");
        _listener.Prefixes.Add(Url.ToString());
        _listener.Start();
        _serving = Task.Run(ServeAsync);
    }

    public Uri Url { get; }

    public IReadOnlyList<string> Rejected { get { lock (_rejected) { return [.. _rejected]; } } }

    public IReadOnlyList<string> Stored { get { lock (_stored) { return [.. _stored]; } } }

    public IReadOnlyList<string> Authorizations { get { lock (_authorizations) { return [.. _authorizations]; } } }

    private async Task ServeAsync()
    {
        while (_listener.IsListening)
        {
            HttpListenerContext context;
            try
            {
                context = await _listener.GetContextAsync();
            }
            catch (Exception e) when (e is HttpListenerException or ObjectDisposedException)
            {
                return;
            }

            var request = context.Request;
            var checksumHeaders = request.Headers.AllKeys
                .Where(name => name is not null && (name.StartsWith("x-amz-checksum", StringComparison.OrdinalIgnoreCase)
                    || name.Equals("x-amz-sdk-checksum-algorithm", StringComparison.OrdinalIgnoreCase)
                    || name.Equals("x-amz-trailer", StringComparison.OrdinalIgnoreCase)))
                .ToList();
            // Over plain http the SDK signs the body in chunks (aws-chunked) whatever the checksum setting; what the services
            // reject is the checksum trailer the default setting adds.
            var chunked = (request.Headers["x-amz-content-sha256"] ?? "").EndsWith("-TRAILER", StringComparison.Ordinal);
            lock (_authorizations)
            {
                _authorizations.Add(request.Headers["Authorization"] ?? "");
            }

            await request.InputStream.CopyToAsync(Stream.Null);
            if (checksumHeaders.Count > 0 || chunked)
            {
                lock (_rejected)
                {
                    _rejected.Add($"{request.HttpMethod} {request.Url!.AbsolutePath}: {string.Join(",", checksumHeaders)}{(chunked ? " checksum-trailer" : "")}");
                }
                context.Response.StatusCode = 400;
            }
            else
            {
                lock (_stored)
                {
                    _stored.Add($"{request.HttpMethod} {request.Url!.AbsolutePath}");
                }
                context.Response.StatusCode = 200;
                context.Response.Headers["ETag"] = "\"d41d8cd98f00b204e9800998ecf8427e\"";
            }

            context.Response.Close();
        }
    }

    public async ValueTask DisposeAsync()
    {
        _listener.Close();
        await _serving;
    }
}
