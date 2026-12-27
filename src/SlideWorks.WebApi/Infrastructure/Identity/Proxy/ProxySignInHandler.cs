using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Options;
using SlideWorks.Core.People;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Google;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// The authenticate scheme the app selector picks when proxy sign-in is on (outside ProxySignInPaths.Skipped).
// Challenge, forbid, sign-in and sign-out stay the cookie's. A request carrying a proxy identity is adopted by email and
// signed in with the ordinary session cookie, or refused with a single redirect to /signin for document GETs.
public sealed class ProxySignInHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IProxyIdentityReader reader,
    IUserDirectory directory,
    ProxySignInSettings settings)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder), IAuthenticationRequestHandler
{
    public new const string Scheme = "ProxySignIn";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var identity = await ReadNormalizedAsync();
        var cookie = await Context.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        if (identity == null)
        {
            return cookie.Succeeded ? cookie : AuthenticateResult.NoResult();
        }

        if (cookie.Succeeded && IssuedFor(cookie.Principal, identity))
        {
            return cookie;
        }

        var account = await directory.AdoptByEmailAsync(identity.Email, identity.Name);
        if (!account.MaySignIn)
        {
            if (cookie.Succeeded)
            {
                await Context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            }

            return AuthenticateResult.NoResult();
        }

        var principal = SessionPrincipal.For(account.User, CookieAuthenticationDefaults.AuthenticationScheme);
        await Context.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            principal,
            new AuthenticationProperties { IsPersistent = true });
        return AuthenticateResult.Success(new AuthenticationTicket(principal, base.Scheme.Name));
    }

    public async Task<bool> HandleRequestAsync()
    {
        if (!settings.IsConfigured || ProxySignInPaths.IsSkipped(Request.Path))
        {
            return false;
        }

        if (!IsDocumentGet(Request))
        {
            return false;
        }

        if (IsNotApprovedSignInPage(Request))
        {
            return false;
        }

        var identity = await ReadNormalizedAsync();
        if (identity == null)
        {
            return false;
        }

        var cookie = await Context.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        if (cookie.Succeeded && IssuedFor(cookie.Principal, identity))
        {
            return false;
        }

        var account = await directory.AdoptByEmailAsync(identity.Email, identity.Name);
        if (account.MaySignIn)
        {
            return false;
        }

        if (cookie.Succeeded)
        {
            await Context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        }

        Response.StatusCode = StatusCodes.Status302Found;
        Response.Headers.Location = $"/signin?error={Uri.EscapeDataString(SignInErrors.NOT_APPROVED)}";
        return true;
    }

    private async Task<ProxyIdentity?> ReadNormalizedAsync()
    {
        var identity = await reader.ReadAsync(Request, Context.RequestAborted);
        if (identity == null)
        {
            return null;
        }

        return identity with { Email = identity.Email.Trim().ToLowerInvariant() };
    }

    // The name is compared as AdoptByEmailAsync would store it, so a proxy that sends a handle doesn't sign the person in
    // again on every request.
    private static bool IssuedFor(ClaimsPrincipal? principal, ProxyIdentity identity)
        => string.Equals(principal?.FindFirstValue(SlideWorksClaims.EMAIL), identity.Email, StringComparison.Ordinal)
           && (DisplayName.UsableName(FreeText.WithoutNul(identity.Name)) is not { } name
               || string.Equals(principal?.FindFirstValue(SlideWorksClaims.NAME), name, StringComparison.Ordinal));

    private static bool IsDocumentGet(HttpRequest request)
        => HttpMethods.IsGet(request.Method)
           && !ProxySignInPaths.IsSkipped(request.Path);

    private static bool IsNotApprovedSignInPage(HttpRequest request)
        => request.Path == "/signin"
           && string.Equals(request.Query["error"], SignInErrors.NOT_APPROVED, StringComparison.Ordinal);
}