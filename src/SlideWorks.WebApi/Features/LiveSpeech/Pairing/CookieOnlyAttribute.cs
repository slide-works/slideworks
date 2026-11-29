using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.LiveSpeech.Pairing;

// A route for a cookie session only: a caller signed in by a device session gets 403 cookie_required, as the
// sign-in code's mint does (K4), so a phone can't sign another phone in.
[AttributeUsage(AttributeTargets.Method)]
public sealed class CookieOnlyAttribute : Attribute, IAuthorizationFilter
{
    public void OnAuthorization(AuthorizationFilterContext context)
    {
        if (context.HttpContext.User.HasClaim(c => c.Type == SlideWorksClaims.DEVICE_SESSION_ID))
        {
            context.Result = new ObjectResult(new RefusalResponse("cookie_required", "Sign in on the web to show a code for a phone."))
            {
                StatusCode = StatusCodes.Status403Forbidden,
            };
        }
    }
}
