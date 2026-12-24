using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.DeviceSessions;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using DeviceSessionStore = SlideWorks.WebApi.Features.DeviceSessions.DeviceSessions;

namespace SlideWorks.WebApi.Tests.DeviceSessions.Bearer;

// A device session that ends after the hub authenticated a connection and before the hub registered it (K5). Ending
// tells DeviceConnections while it has nothing to abort, so only the re-read after registering can drop the connection.
// EndingDeviceSessions ends the session right after the handler's touch: the negotiate request and the WebSocket connect
// each authenticate, so the second touch is the connect's, and the end lands between its authentication and
// OnConnectedAsync.
// It bounds real elapsed time, so it runs alone.
[TestFixture]
[NonParallelizable]
public class BearerHubRaceTests : ApiTestFixture
{
    private const int NEGOTIATE_THEN_CONNECT = 2;

    private readonly List<HubReceiver> _receivers = [];

    private readonly Lock _trapLock = new();

    private Guid? _armed;

    private int _touchesLeft;

    private DeviceSessionRowSeed Seed => new(Factory.Services);

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddScoped<DeviceSessionStore>()
        .AddScoped<IDeviceSessions>(provider => new EndingDeviceSessions(provider.GetRequiredService<DeviceSessionStore>(), EndAfterThisTouch));

    [TearDown]
    public async Task DisconnectAsync()
    {
        lock (_trapLock)
        {
            _armed = null;
        }
        foreach (var receiver in _receivers)
        {
            await receiver.DisposeAsync();
        }
        _receivers.Clear();
    }

    [Test]
    public async Task Hub_WhenSessionEndsBeforeRegistration_ShouldDropConnection()
    {
        var (session, secret) = await Seed.CreateAsync(TestUser.Sam);
        Arm(session.Id, NEGOTIATE_THEN_CONNECT);

        var phone = await HubReceiver.StartAsync(Factory, new HubReceiverOptions { Bearer = secret });
        _receivers.Add(phone);
        var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        phone.Connection.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };
        if (phone.Connection.State == HubConnectionState.Disconnected)
        {
            closed.TrySetResult();
        }

        IsArmed().ShouldBeFalse("the session should have ended inside the WebSocket connect's authentication");
        (await Task.WhenAny(closed.Task, Task.Delay(TimeSpan.FromSeconds(1)))).ShouldBe(closed.Task, "the server should drop the connection within one second");
        phone.Connection.State.ShouldBe(HubConnectionState.Disconnected);
    }

    private void Arm(Guid sessionId, int touches)
    {
        lock (_trapLock)
        {
            _armed = sessionId;
            _touchesLeft = touches;
        }
    }

    private bool IsArmed()
    {
        lock (_trapLock)
        {
            return _armed != null;
        }
    }

    private bool EndAfterThisTouch(Guid sessionId)
    {
        lock (_trapLock)
        {
            if (_armed != sessionId || --_touchesLeft > 0)
            {
                return false;
            }
            _armed = null;
            return true;
        }
    }
}
