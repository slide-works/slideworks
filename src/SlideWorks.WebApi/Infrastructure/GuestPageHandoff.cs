using SlideWorks.WebApi.Features.Join;

namespace SlideWorks.WebApi.Infrastructure;

// The app's WebView loads the guest page with the app's guest id in a header (C3). On that document request, GuestCookie.HandOff
// sets sw_guest from it, so the page's HTTP calls use the same guest as the app's native connection. Only the guest page paths
// (/j/{code}, /join) and only a GET from the app (CLIENT_HEADER: app); everything else is untouched.
public class GuestPageHandoff(RequestDelegate next)
{
    private static readonly PathString JOIN = new("/join");
    private static readonly PathString GUEST = new("/j");

    public Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        if (HttpMethods.IsGet(request.Method)
            && request.Headers[GuestCookie.CLIENT_HEADER].ToString() == GuestCookie.APP_CLIENT
            && (request.Path.Equals(JOIN, StringComparison.OrdinalIgnoreCase) || request.Path.StartsWithSegments(GUEST, StringComparison.OrdinalIgnoreCase)))
        {
            GuestCookie.HandOff(request, context.Response);
        }
        return next(context);
    }
}
