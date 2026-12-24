using System.Net;
using System.Net.Sockets;
using SlideWorks.WebApi.Features.TeamDirectory;

namespace SlideWorks.WebApi.Tests.Support;

// The settings of a test host with a team directory: each call takes its own free loopback port, so call it once per host.
// A fixture copies Config() into its ExtraConfig; TwoInstances takes it as hostConfig.
public static class DirectoryOn
{
    public static IReadOnlyDictionary<string, string?> Config() => new Dictionary<string, string?> { [DirectorySettings.PORT] = FreePort().ToString() };

    public static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}
