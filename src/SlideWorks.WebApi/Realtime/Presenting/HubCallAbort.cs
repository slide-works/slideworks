using Microsoft.AspNetCore.SignalR;

namespace SlideWorks.WebApi.Realtime.Presenting;

// The abort token of the hub call in progress (the connection's ConnectionAborted), for registry code that DeckHub calls
// without passing it on. A group add for a connection that has gone waits for the Redis backplane's acknowledgement (about 30 s)
// while the deck's lock is held; the registry bounds that wait with this token. None outside a hub call.
public sealed class HubCallAbort : IHubFilter
{
    private static readonly AsyncLocal<CancellationToken> _current = new();

    public static CancellationToken Token => _current.Value;

    public async ValueTask<object?> InvokeMethodAsync(HubInvocationContext invocationContext, Func<HubInvocationContext, ValueTask<object?>> next)
    {
        _current.Value = invocationContext.Context.ConnectionAborted;
        try
        {
            return await next(invocationContext);
        }
        finally
        {
            _current.Value = default;
        }
    }
}
