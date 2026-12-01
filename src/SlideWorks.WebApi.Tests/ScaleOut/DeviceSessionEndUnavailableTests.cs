using System.Net;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.DeviceSessions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Ending a device session with the pod-signal bus unreachable (C5, D19): the sockets on this pod are dropped first, and the
// caller is told with 503 live_unavailable, not success, because sockets on other pods may still be authenticated.
[TestFixture]
[CancelAfter(30000)]
public class DeviceSessionEndUnavailableTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.Decorate<IPodSignals>((_, inner) => new FailingPodSignals(inner));

    [Test]
    public async Task Revoke_WhenThePodSignalCannotBePublished_ShouldDropLocalSocketsAndAnswer503()
    {
        var (session, secret) = await new DeviceSessionRowSeed(Factory.Services).CreateAsync(TestUser.Sam);
        await using var phone = await HubReceiver.StartAsync(Factory, new HubReceiverOptions { Bearer = secret });
        var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        phone.Connection.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };
        // Served after OnConnectedAsync registered the connection, so only the end can drop it.
        await phone.Connection.InvokeAsync("LeavePresentation", "deck_none");

        var response = await Client.DeleteAsync($"/api/auth/device-sessions/{session.Id}");

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await response.Content.ReadAsStringAsync()).ShouldBe("{\"error\":\"live_unavailable\"}");
        await closed.Task.BoundedAsync();
        phone.Connection.State.ShouldBe(HubConnectionState.Disconnected);
    }
}
