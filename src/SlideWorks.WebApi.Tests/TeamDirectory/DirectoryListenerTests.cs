using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// The local listener as a socket: where it listens, how it starts and how it stops (C2). ListenerGuardTests has what it
// refuses.
[TestFixture]
public class DirectoryListenerTests : ApiTestFixture
{
    private readonly CollectedLogger<DirectoryListener> _log = new();

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    protected override Action<IServiceCollection> ConfigureTestServices => services => services.AddSingleton<ILogger<DirectoryListener>>(_log);

    private int Port => Factory.Services.GetRequiredService<DirectorySettings>().Port!.Value;

    [Test]
    public async Task Start_WhenThePortIsUnset_ShouldListenOnNothing()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var log = new CollectedLogger<DirectoryListener>();
        try
        {
            await using var factory = TestAppFactory.Create(dbPath, Clock, configureServices: services => services.AddSingleton<ILogger<DirectoryListener>>(log));
            using var client = factory.CreateClient();

            using var health = await client.GetAsync("/health");

            health.StatusCode.ShouldBe(HttpStatusCode.OK);
            // The same collector hears a host with a port, below.
            log.Messages.Items.ShouldBeEmpty();
            _log.Messages.Items.ShouldContain($"The team directory answers on loopback port {Port}");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [TestCase("127.0.0.1")]
    [TestCase("[::1]")]
    [TestCase("localhost")]
    public async Task Request_WhenSentToLoopback_ShouldAnswer(string host)
    {
        if (host == "[::1]" && !HostHasIPv6Loopback())
        {
            Assert.Ignore("This host has no IPv6 loopback.");
        }
        using var scim = new ScimClient(Port, host);

        using var response = await scim.GetAsync("Nothing");

        // The listener's own 404, which the app's server never words this way.
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType!.MediaType.ShouldBe(ScimClient.MEDIA_TYPE);
        var error = await ScimClient.ReadAsync(response);
        error.GetProperty("status").GetString().ShouldBe("404");
        error.GetProperty("schemas")[0].GetString().ShouldBe("urn:ietf:params:scim:api:messages:2.0:Error");
        error.TryGetProperty("scimType", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Bind_WhenThePortIsSet_ShouldNotAnswerOnAnotherAddress()
    {
        var other = NetworkInterface.GetAllNetworkInterfaces()
            .Where(card => card.OperationalStatus == OperationalStatus.Up && card.NetworkInterfaceType != NetworkInterfaceType.Loopback)
            .SelectMany(card => card.GetIPProperties().UnicastAddresses)
            .Select(unicast => unicast.Address)
            .FirstOrDefault(address => address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(address));
        if (other is null)
        {
            Assert.Ignore("This host has no IPv4 address besides loopback.");
        }

        (await ConnectsAsync(IPAddress.Loopback, Port)).ShouldBeTrue();
        (await ConnectsAsync(other, Port)).ShouldBeFalse();
    }

    [Test]
    public async Task Start_WhenThePortIsTaken_ShouldFailAndNameTheSetting()
    {
        using var taken = new TcpListener(IPAddress.Loopback, 0);
        taken.Start();
        var port = ((IPEndPoint)taken.LocalEndpoint).Port;
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            await using var factory = TestAppFactory.Create(dbPath, Clock, new Dictionary<string, string?> { [DirectorySettings.PORT] = port.ToString() });

            var failure = Should.Throw<InvalidOperationException>(() => factory.CreateClient());

            failure.Message.ShouldContain("SLIDEWORKS_DIRECTORY_PORT", Case.Sensitive);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Start_WhenTwoHostsShareAProcess_ShouldListenOnEachPortAndStopOnItsOwn()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var port = DirectoryOn.FreePort();
        try
        {
            var factory = TestAppFactory.Create(dbPath, Clock, new Dictionary<string, string?> { [DirectorySettings.PORT] = port.ToString() });
            using var client = factory.CreateClient();

            (await ConnectsAsync(IPAddress.Loopback, Port)).ShouldBeTrue();
            (await ConnectsAsync(IPAddress.Loopback, port)).ShouldBeTrue();
            await factory.DisposeAsync();

            (await ConnectsAsync(IPAddress.Loopback, port)).ShouldBeFalse();
            (await ConnectsAsync(IPAddress.Loopback, Port)).ShouldBeTrue();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Stop_WhenARequestIsInFlight_ShouldFinishItBeforeTheAppGoes()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var port = DirectoryOn.FreePort();
        try
        {
            var factory = TestAppFactory.Create(dbPath, Clock, new Dictionary<string, string?> { [DirectorySettings.PORT] = port.ToString() });
            using var client = factory.CreateClient();
            using var handler = new SocketsHttpHandler { UseProxy = false, Expect100ContinueTimeout = TimeSpan.FromMinutes(1) };
            using var http = new HttpClient(handler);
            // The server asks for the body (100 Continue) once it is reading it, so the request is then in flight.
            var body = new HeldContent();
            using var request = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{port}/scim/v2/Nothing") { Content = body };
            request.Headers.ExpectContinue = true;
            var sending = http.SendAsync(request);
            await WithinAsync(body.Asked);
            // ApplicationStopped follows every service's stop and precedes their disposal.
            var stopped = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            factory.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopped.Register(() => stopped.SetResult());

            var stopping = factory.DisposeAsync().AsTask();
            var refused = Task.Run(async () =>
            {
                while (await ConnectsAsync(IPAddress.Loopback, port))
                {
                    await Task.Yield();
                }
            });
            await WithinAsync(refused);
            // Time for an app that doesn't wait for the listener to finish stopping; one that does never gets there.
            await Task.WhenAny(stopped.Task, Task.Delay(TimeSpan.FromSeconds(2)));
            stopped.Task.IsCompleted.ShouldBeFalse("The app went on stopping with a directory request still in flight.");
            body.Release();

            await WithinAsync(sending);
            using var response = await sending;
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
            await WithinAsync(stopping);
            stopped.Task.IsCompleted.ShouldBeTrue();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static bool HostHasIPv6Loopback()
    {
        if (!Socket.OSSupportsIPv6)
        {
            return false;
        }
        try
        {
            using var probe = new TcpListener(IPAddress.IPv6Loopback, 0);
            probe.Start();
            return true;
        }
        catch (SocketException)
        {
            return false;
        }
    }

    private static async Task<bool> ConnectsAsync(IPAddress address, int port)
    {
        using var client = new TcpClient(address.AddressFamily);
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        try
        {
            await client.ConnectAsync(address, port, limit.Token);
            return true;
        }
        catch (Exception e) when (e is SocketException or OperationCanceledException)
        {
            return false;
        }
    }

    private static async Task WithinAsync(Task task)
    {
        if (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(10))) != task)
        {
            throw new TimeoutException("Nothing happened within 10 seconds.");
        }
        await task;
    }
}
