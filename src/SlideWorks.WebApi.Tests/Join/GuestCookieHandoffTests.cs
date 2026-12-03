using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Join;

// C3: the app loads the guest page (/j/{code}) with its guest id in X-SlideWorks-Guest, and the document response sets sw_guest
// from it, so the page's own HTTP calls use the app's guest. Only when the request has no valid cookie and the header id is
// valid. The assertions are on the Set-Cookie header, whatever the SPA fallback answers in the test host.
[TestFixture]
[CancelAfter(30000)]
public class GuestCookieHandoffTests : ApiTestFixture
{
    private const string GUEST = "0123456789abcdef0123456789abcdef";
    private const string OTHER = "fedcba9876543210fedcba9876543210";
    private const string PAGE = "/j/123456";

    [Test]
    public async Task GuestPage_WhenAppSendsGuestHeader_ShouldSetTheGuestCookie()
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await anonymous.SendAsync(Page(app: true, header: GUEST, cookie: null));

        var cookie = response.Headers.GetValues("Set-Cookie").Single();
        cookie.ShouldStartWith($"{GuestCookie.NAME}={GUEST};");
        cookie.ShouldContain("httponly", Case.Insensitive);
        cookie.ShouldContain("samesite=lax", Case.Insensitive);
        cookie.ShouldContain($"max-age={(int)GuestCookie.LIFETIME.TotalSeconds}", Case.Insensitive);
        response.Headers.CacheControl?.NoStore.ShouldBeTrue();
    }

    // The app's contracted bare join URL (six digits) is a guest page too, with the same rules.
    [Test]
    public async Task GuestPage_WhenBareCode_ShouldSetTheGuestCookieOnlyForTheApp()
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var app = await anonymous.SendAsync(Page(app: true, header: GUEST, cookie: null, path: "/123456"));
        using var browser = await anonymous.SendAsync(Page(app: false, header: GUEST, cookie: null, path: "/123456"));
        using var kept = await anonymous.SendAsync(Page(app: true, header: GUEST, cookie: OTHER, path: "/123456"));
        using var notACode = await anonymous.SendAsync(Page(app: true, header: GUEST, cookie: null, path: "/12345"));

        app.Headers.GetValues("Set-Cookie").Single().ShouldStartWith($"{GuestCookie.NAME}={GUEST};");
        browser.Headers.Contains("Set-Cookie").ShouldBeFalse();
        kept.Headers.Contains("Set-Cookie").ShouldBeFalse();
        notACode.Headers.Contains("Set-Cookie").ShouldBeFalse();
    }

    [Test]
    public async Task GuestPage_WhenCookieAlreadyValid_ShouldKeepIt()
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await anonymous.SendAsync(Page(app: true, header: GUEST, cookie: OTHER));

        response.Headers.Contains("Set-Cookie").ShouldBeFalse();
    }

    [TestCase("NOT-A-GUEST-ID")]
    [TestCase("")]
    public async Task GuestPage_WhenHeaderIdInvalid_ShouldNotSetCookie(string header)
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await anonymous.SendAsync(Page(app: true, header: header, cookie: null));

        response.Headers.Contains("Set-Cookie").ShouldBeFalse();
    }

    // Only the app, only a guest page: a browser sending the header, or another path, gets nothing handed over.
    [Test]
    public async Task GuestPage_WhenNotTheAppOrNotAGuestPage_ShouldNotSetTheGuestCookie()
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var browser = await anonymous.SendAsync(Page(app: false, header: GUEST, cookie: null));
        using var elsewhere = await anonymous.SendAsync(Page(app: true, header: GUEST, cookie: null, path: "/decks"));

        browser.Headers.Contains("Set-Cookie").ShouldBeFalse();
        elsewhere.Headers.Contains("Set-Cookie").ShouldBeFalse();
    }

    private static HttpRequestMessage Page(bool app, string header, string? cookie, string path = PAGE)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (app)
        {
            request.Headers.Add(GuestCookie.CLIENT_HEADER, GuestCookie.APP_CLIENT);
        }
        request.Headers.TryAddWithoutValidation(GuestCookie.HEADER, header);
        if (cookie != null)
        {
            request.Headers.Add("Cookie", $"{GuestCookie.NAME}={cookie}");
        }
        return request;
    }
}
