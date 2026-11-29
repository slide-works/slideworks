using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure.Identity.Password;

namespace SlideWorks.WebApi.Infrastructure.Identity.Google;

// The sign-in page's one request. Anonymous: whoever is on /signin is signed out.
[Route("api/signin/options")]
public class SignInOptionsController(GoogleSignInSettings settings, TestAccountSettings testAccount) : ApiControllerBase
{
    [AllowAnonymous]
    [HttpGet]
    [ProducesResponseType<SignInOptionsView>(StatusCodes.Status200OK)]
    public SignInOptionsView Get() => new(settings.IsConfigured, testAccount.IsConfigured);
}
