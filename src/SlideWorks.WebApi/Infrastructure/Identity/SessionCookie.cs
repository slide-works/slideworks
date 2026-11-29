using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using SlideWorks.WebApi.Features.Accounts;

namespace SlideWorks.WebApi.Infrastructure.Identity;

// What every sign-in (Google, the review account's password) hands HttpContext.SignInAsync to start a person's cookie
// session, so each carries the same scheme, claims (SessionPrincipal) and lifetime:
// http.SignInAsync(SessionCookie.SCHEME, SessionCookie.PrincipalFor(user), SessionCookie.Properties()).
// Callers check Access first: a rejected person gets no session.
public static class SessionCookie
{
    public const string SCHEME = CookieAuthenticationDefaults.AuthenticationScheme;

    public static ClaimsPrincipal PrincipalFor(User user) => SessionPrincipal.For(user, SCHEME);

    // A new instance each time: the handler writes into it.
    public static AuthenticationProperties Properties() => new() { IsPersistent = true };
}
