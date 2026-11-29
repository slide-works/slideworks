using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Accounts;

namespace SlideWorks.WebApi.Infrastructure.Identity;

// 200 with body, after issuing the person's session cookie (SessionCookie): how a sign-in route answers a sign-in that
// worked, so its controller stays a one-line delegation.
public sealed class SessionSignInResult(User user, object body) : IActionResult
{
    public async Task ExecuteResultAsync(ActionContext context)
    {
        await context.HttpContext.SignInAsync(SessionCookie.SCHEME, SessionCookie.PrincipalFor(user), SessionCookie.Properties());
        await new OkObjectResult(body).ExecuteResultAsync(context);
    }
}
