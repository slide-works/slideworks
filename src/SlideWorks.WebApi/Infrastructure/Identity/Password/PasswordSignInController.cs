using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.OAuth.Token;

namespace SlideWorks.WebApi.Infrastructure.Identity.Password;

// POST /api/signin/password { email, password, returnTo }: the review account's sign-in (PasswordSignIn). Anonymous,
// rate-limited, never cached; under /api, so CrossSiteWriteGuard refuses one another site sends. On success it issues
// the same session cookie as Google sign-in and answers where to go next.
[Route("api/signin/password")]
public class PasswordSignInController(PasswordSignIn signIn) : ApiControllerBase
{
    [HttpPost]
    [AllowAnonymous]
    [NoStore]
    [ProducesResponseType<PasswordSignInView>(StatusCodes.Status200OK)]
    [ProducesResponseType<RefusalResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public Task<SessionSignInResult> Post(PasswordSignInRequest request) => signIn.SignInAsync(request, HttpContext.Connection.RemoteIpAddress);
}
