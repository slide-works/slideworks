using System.Net;
using System.Reflection;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.DeviceSessions;
using SlideWorks.WebApi.Tests.Support;
using DeviceSessionStore = SlideWorks.WebApi.Features.DeviceSessions.DeviceSessions;

namespace SlideWorks.WebApi.Tests.DeviceSessions;

// Two revokes of one device that pass the ownership read together: the loser's EndAsync finds it already ended and
// answers false. The store here ends every session once before the call under test, so that call is always the loser.
[TestFixture]
public class DeviceRevokeRaceTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
        services.AddScoped(provider => RaceLoser.Wrap(ActivatorUtilities.CreateInstance<DeviceSessionStore>(provider)));

    [Test]
    public async Task Revoke_WhenEndedBetweenOwnershipCheckAndEnd_ShouldReturn404()
    {
        var person = TestUser.NewApproved();
        using var client = ClientFor(person);
        var (session, _) = await new DeviceSessionRowSeed(Factory.Services).CreateAsync(person);

        using var response = await client.DeleteAsync($"/api/auth/device-sessions/{session.Id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"Not found"}""");
    }

    // The store, except EndAsync first ends the session itself, as the racing revoke would have, then makes the real call.
    public class RaceLoser : DispatchProxy
    {
        private IDeviceSessions _inner = null!;

        public static IDeviceSessions Wrap(IDeviceSessions inner)
        {
            var proxy = Create<IDeviceSessions, RaceLoser>();
            ((RaceLoser)(object)proxy)._inner = inner;
            return proxy;
        }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
            => targetMethod!.Name == nameof(IDeviceSessions.EndAsync) ? EndTwiceAsync(args!) : targetMethod.Invoke(_inner, args);

        private async Task<bool> EndTwiceAsync(object?[] args)
        {
            await _inner.EndAsync((Guid)args[0]!, (DeviceSessionEndReason)args[1]!);
            return await _inner.EndAsync((Guid)args[0]!, (DeviceSessionEndReason)args[1]!);
        }
    }
}
