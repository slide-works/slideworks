namespace SlideWorks.WebApi.Realtime.LiveState;

// Live state could not be reached (Redis down or too slow, D19). On a hub it reaches the caller as a HubException
// "live_unavailable" (LiveUnavailableHubFilter); over HTTP as 503 {"error":"live_unavailable"} (ApiExceptionFilterAttribute).
public sealed class LiveUnavailableException(string message, Exception? inner) : Exception(message, inner)
{
    public const string CODE = "live_unavailable";
}
