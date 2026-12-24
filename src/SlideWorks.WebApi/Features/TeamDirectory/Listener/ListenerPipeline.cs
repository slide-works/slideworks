using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Routing;
using Microsoft.Net.Http.Headers;

namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// What every request on the listener goes through, in order:
//  1. the guards (C2), which keep a page drawn by the server's own browser from reaching these endpoints,
//  2. the body, read whole up to MAX_BODY_BYTES, so a body that is too big is refused before a handler writes anything,
//  3. a scope of the app's own container as HttpContext.RequestServices,
// and every refusal and failure leaves as a SCIM error.
public static class ListenerPipeline
{
    public const long MAX_BODY_BYTES = 8 * 1024 * 1024;

    private const string FAILED = "The request failed. The server's log has the details.";

    // The host names a caller inside the container uses. Anything else is a name that was made to resolve to loopback.
    private static readonly string[] LOOPBACK_HOSTS = ["127.0.0.1", "[::1]", "localhost"];

    public static void Use(IApplicationBuilder app, IServiceScopeFactory scopes, ILogger logger)
        => app.Use(next => context => RunAsync(context, next, scopes, logger));

    // AG0003 is about helpers taking the whole HttpContext; this is the middleware itself.
#pragma warning disable AG0003
    private static async Task RunAsync(HttpContext context, RequestDelegate next, IServiceScopeFactory scopes, ILogger logger)
#pragma warning restore AG0003
    {
        try
        {
            Guard(context.Request, context.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody ?? false);

            await using var body = new MemoryStream();
            await context.Request.Body.CopyToAsync(body, context.RequestAborted);
            body.Position = 0;
            context.Request.Body = body;

            await using var scope = scopes.CreateAsyncScope();
            context.RequestServices = scope.ServiceProvider;
            await next(context);

            // Routing's own answers, for a path or a method that isn't there, have no body.
            var response = context.Response;
            if (!response.HasStarted && response.ContentType is null
                && response.StatusCode is StatusCodes.Status404NotFound or StatusCodes.Status405MethodNotAllowed)
            {
                await ScimJson.WriteErrorAsync(response, response.StatusCode,
                    response.StatusCode == StatusCodes.Status404NotFound ? "There is nothing at this address." : "This address doesn't take that method.");
            }
        }
        catch (ScimException e) when (!context.Response.HasStarted)
        {
            await ScimJson.WriteErrorAsync(context.Response, e.Status, e.Message, e.ScimType);
        }
        // Kestrel's own refusals while the body is read, such as 413.
        catch (BadHttpRequestException e) when (!context.Response.HasStarted)
        {
            await ScimJson.WriteErrorAsync(context.Response, e.StatusCode,
                e.StatusCode == StatusCodes.Status413PayloadTooLarge ? "The request is over 8 MB." : "The request couldn't be read.");
        }
        catch (Exception e) when (!context.RequestAborted.IsCancellationRequested)
        {
            LogFailure(logger, context.Request.Method, (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText, e.GetType().Name, e.StackTrace);
            if (!context.Response.HasStarted)
            {
                await ScimJson.WriteErrorAsync(context.Response, StatusCodes.Status500InternalServerError, FAILED);
            }
        }
    }

    // The type and the stack only: an exception's message can hold an email address or a team's name. The route is the
    // pattern, never the path or the query, for the same reason.
    private static void LogFailure(ILogger logger, string method, string? route, string exceptionType, string? stackTrace)
        => logger.LogError("A team directory request failed: {Method} {Route} threw {ExceptionType}\n{StackTrace}", method, route, exceptionType, stackTrace);

    private static void Guard(HttpRequest request, bool hasBody)
    {
        if (!LOOPBACK_HOSTS.Contains(request.Host.Host, StringComparer.OrdinalIgnoreCase))
        {
            throw new ScimException(StatusCodes.Status403Forbidden, "This endpoint answers only to a loopback host name.");
        }
        // A browser sends Origin with every request a page could use to write here, and Sec-Fetch-* with every request to
        // a loopback address, navigations and images included.
        if (request.Headers.ContainsKey(HeaderNames.Origin)
            || request.Headers.Keys.Any(name => name.StartsWith("Sec-Fetch-", StringComparison.OrdinalIgnoreCase)))
        {
            throw new ScimException(StatusCodes.Status403Forbidden, "This endpoint doesn't answer web pages.");
        }
        // A DELETE has no body, so no media type to check.
        var writes = hasBody || HttpMethods.IsPost(request.Method) || HttpMethods.IsPut(request.Method) || HttpMethods.IsPatch(request.Method);
        if (writes && !IsJson(request.ContentType))
        {
            throw new ScimException(StatusCodes.Status415UnsupportedMediaType, $"Send {ScimJson.MEDIA_TYPE} or application/json.");
        }
    }

    // The media type alone: a parameter such as charset doesn't matter.
    private static bool IsJson(string? contentType)
        => MediaTypeHeaderValue.TryParse(contentType, out var type)
            && (type.MediaType.Equals(ScimJson.MEDIA_TYPE, StringComparison.OrdinalIgnoreCase)
                || type.MediaType.Equals("application/json", StringComparison.OrdinalIgnoreCase));
}
