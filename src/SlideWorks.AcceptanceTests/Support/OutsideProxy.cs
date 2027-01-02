using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.Playwright.TestAdapter;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Support;

// Browsers under test can't reach the internet (SW-2190). Every browser the run launches sends what isn't for this machine
// here. The address is recorded, the connection is closed without an answer, and AcceptanceTest fails the test. A route on
// the page or its context can't do this: it misses a keepalive request that is sent while the page is left. An address
// that a test answers itself with RouteAsync never gets here.
public sealed class OutsideProxy : IDisposable
{
    private const string THIS_MACHINE = "localhost,127.0.0.1";

    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CollectedItems<string> _addresses = new();
    private int _seen;

    // Before the first browser starts. acceptance.runsettings is what makes LaunchOptions one object for the whole run.
    public void Start()
    {
        _listener.Start();
        _ = AcceptAsync();
        PlaywrightSettingsProvider.LaunchOptions.Proxy = new Proxy { Server = $"http://{_listener.LocalEndpoint}", Bypass = THIS_MACHINE };
        PlaywrightSettingsProvider.LaunchOptions.Proxy.ShouldNotBeNull("acceptance.runsettings isn't in use, so browsers could reach the internet.");
    }

    // The addresses tried since the last call.
    public IReadOnlyList<string> Take()
    {
        var fresh = _addresses.Items.Skip(_seen).ToList();
        _seen += fresh.Count;
        return fresh;
    }

    public Task WhenTriedAsync(string address) => _addresses.WhenAsync(tried => tried.Any(one => one.Contains(address, StringComparison.Ordinal)));

    public void Dispose() => _listener.Dispose();

    private async Task AcceptAsync()
    {
        try
        {
            while (true)
            {
                _ = RefuseAsync(await _listener.AcceptTcpClientAsync());
            }
        }
        catch (Exception e) when (e is SocketException or ObjectDisposedException or InvalidOperationException)
        {
            // The run is over.
        }
    }

    // The request line is "GET http://host/path HTTP/1.1", or "CONNECT host:443 HTTP/1.1" for https and wss.
    private async Task RefuseAsync(TcpClient client)
    {
        using (client)
        {
            using var reader = new StreamReader(client.GetStream(), Encoding.ASCII);
            try
            {
                if (await reader.ReadLineAsync() is { } line)
                {
                    _addresses.Add(line.Split(' ').ElementAtOrDefault(1) ?? line);
                }
            }
            catch (IOException)
            {
                // The browser opened a spare connection and dropped it: nothing was asked for.
            }
        }
    }
}
