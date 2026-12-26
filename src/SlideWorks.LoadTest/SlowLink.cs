using System.Diagnostics;
using System.Net;
using System.Net.Sockets;

namespace SlideWorks.LoadTest;

// A slow link to the app, inside the tool and with no rights beyond its own sockets: a port on this machine that passes
// each connection on, and reads what the app sends no faster than the given speed. Its socket to the app asks for a small
// receive buffer, so what it hasn't read waits in the app's own send buffer (about 0.4 MB on Linux) and then in the app,
// as with a slow network. What goes to the app is passed on at once.
public sealed class SlowLink : IAsyncDisposable
{
    private const int CHUNK = 4 * 1024;
    private const int RECEIVE_BUFFER = 32 * 1024;

    private readonly Uri _app;
    private readonly double _bytesPerSecond;
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _stop = new();
    private readonly Task _accepting;

    public SlowLink(Uri app, int kbit)
    {
        _app = app;
        _bytesPerSecond = kbit * 1000d / 8;
        _listener.Start();
        Url = new Uri($"http://127.0.0.1:{((IPEndPoint)_listener.LocalEndpoint).Port}");
        _accepting = AcceptAsync();
    }

    public Uri Url { get; }

    public async ValueTask DisposeAsync()
    {
        await _stop.CancelAsync();
        _listener.Stop();
        await _accepting;
        _stop.Dispose();
        _listener.Dispose();
    }

    private async Task AcceptAsync()
    {
        var connections = new List<Task>();
        try
        {
            while (!_stop.IsCancellationRequested)
            {
                connections.Add(PassAsync(await _listener.AcceptSocketAsync(_stop.Token)));
            }
        }
        catch (Exception e) when (e is OperationCanceledException or SocketException or ObjectDisposedException)
        {
            // The run is over.
        }
        await Task.WhenAll(connections);
    }

    private async Task PassAsync(Socket near)
    {
        using var nearSocket = near;
        using var far = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        try
        {
            far.ReceiveBufferSize = RECEIVE_BUFFER;
            await far.ConnectAsync(_app.Host, _app.Port, _stop.Token);
            // Each way ends on its own, so what the link still holds is passed on after the app has finished.
            await Task.WhenAll(CopyAsync(near, far, null), CopyAsync(far, near, _bytesPerSecond));
        }
        catch (Exception e) when (e is OperationCanceledException or SocketException)
        {
            // One side went, or the run is over.
        }
    }

    // Each chunk is paid for in time before the next is read. A link that has been idle saves nothing up.
    private async Task CopyAsync(Socket from, Socket to, double? bytesPerSecond)
    {
        var buffer = new byte[CHUNK];
        var free = Stopwatch.GetTimestamp();
        int count;
        while ((count = await from.ReceiveAsync(buffer, SocketFlags.None, _stop.Token)) > 0)
        {
            await to.SendAsync(buffer.AsMemory(0, count), SocketFlags.None, _stop.Token);
            if (bytesPerSecond is { } speed)
            {
                free = Math.Max(free, Stopwatch.GetTimestamp() - (Stopwatch.Frequency / 10)) + (long)(count / speed * Stopwatch.Frequency);
                var wait = Stopwatch.GetElapsedTime(Stopwatch.GetTimestamp(), free);
                if (wait > TimeSpan.Zero)
                {
                    await Task.Delay(wait, TimeProvider.System, _stop.Token);
                }
            }
        }
        to.Shutdown(SocketShutdown.Send);
    }
}
