using SlideWorks.WebApi.Features.DeviceSessions;
using SlideWorks.WebApi.Features.DeviceSessions.Data;
using SlideWorks.WebApi.Features.DeviceSessions.Views;
using DeviceSessionStore = SlideWorks.WebApi.Features.DeviceSessions.DeviceSessions;

namespace SlideWorks.WebApi.Tests.DeviceSessions.Bearer;

// The real IDeviceSessions, which also ends a session right after a TouchAsync when endAfterTouch says so. The device
// bearer handler touches the session last, after it found it live, so this ends a session between a request's
// authentication and whatever runs next (for the hub, OnConnectedAsync registering the connection). A fixture swaps it
// in with ConfigureTestServices.
public sealed class EndingDeviceSessions(DeviceSessionStore inner, Func<Guid, bool> endAfterTouch) : IDeviceSessions
{
    public Task<(DeviceSession Session, string Secret)> CreateAsync(Guid userId, string deviceName) => inner.CreateAsync(userId, deviceName);

    public Task<DeviceSession?> FindBySecretAsync(string secret) => inner.FindBySecretAsync(secret);

    public async Task TouchAsync(DeviceSession session)
    {
        await inner.TouchAsync(session);
        if (endAfterTouch(session.Id))
        {
            await inner.EndAsync(session.Id, DeviceSessionEndReason.WebSignOut);
        }
    }

    public bool IsLive(DeviceSession session, DateTimeOffset now) => inner.IsLive(session, now);

    public Task<bool> IsLiveByIdAsync(Guid sessionId) => inner.IsLiveByIdAsync(sessionId);

    public Task<bool> EndAsync(Guid sessionId, DeviceSessionEndReason reason) => inner.EndAsync(sessionId, reason);

    public Task<IReadOnlyList<DeviceRow>> ListRowsAsync(Guid userId, Guid? currentSessionId = null) => inner.ListRowsAsync(userId, currentSessionId);

    public Task<string> MintCodeAsync(Guid userId, string deviceName, string challenge, DateTimeOffset? accessStamp)
        => inner.MintCodeAsync(userId, deviceName, challenge, accessStamp);

    public Task<(Guid UserId, string DeviceName)?> RedeemCodeAsync(string code, string verifier) => inner.RedeemCodeAsync(code, verifier);
}
