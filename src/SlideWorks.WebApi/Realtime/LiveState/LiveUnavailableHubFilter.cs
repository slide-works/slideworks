using Microsoft.AspNetCore.SignalR;

namespace SlideWorks.WebApi.Realtime.LiveState;

// Turns a LiveUnavailableException from a hub method into the HubException the client's invoke rejects with. The details
// stay in the log: the caller gets the code only.
public sealed class LiveUnavailableHubFilter(ILogger<LiveUnavailableHubFilter> logger) : IHubFilter
{
    public async ValueTask<object?> InvokeMethodAsync(HubInvocationContext invocationContext, Func<HubInvocationContext, ValueTask<object?>> next)
    {
        try
        {
            return await next(invocationContext);
        }
        catch (LiveUnavailableException e)
        {
            logger.LogWarning(e, "{Method} failed: live state is unavailable.", invocationContext.HubMethodName);
            throw new HubException(LiveUnavailableException.CODE);
        }
    }
}
