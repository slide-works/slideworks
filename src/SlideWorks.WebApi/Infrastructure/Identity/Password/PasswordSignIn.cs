using System.Net;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity.Google;

namespace SlideWorks.WebApi.Infrastructure.Identity.Password;

// Password sign-in, which only the review account has (TestAccountSettings). Every refusal is the same 401 with the same
// message, whatever the reason: password sign-in off, another email, a wrong password, or the account rejected, revoked
// or made an admin. A password never opens an admin session. Logs name the kind of refusal, never an email or a password.
[RegisterPerRequest]
public sealed class PasswordSignIn(
    TestAccountSettings settings,
    IUserDirectory users,
    PasswordSignInLimiter limiter,
    ILogger<PasswordSignIn> logger)
{
    public const string REFUSED_CODE = "sign_in_refused";

    public const string REFUSED_MESSAGE = "That email and password don't match an account on this server.";

    public async Task<SessionSignInResult> SignInAsync(PasswordSignInRequest request, IPAddress? remoteAddress)
    {
        if (!limiter.TryAcquire(remoteAddress, out var retryAfter))
        {
            throw new TooManyRequestsException("too_many_attempts", retryAfter);
        }
        if (!settings.Matches(request.Email, request.Password))
        {
            logger.LogInformation("Password sign-in refused: password sign-in is off or the email and password don't match");
            throw Refused();
        }
        var user = await users.FindByEmailAsync(settings.Email!);
        if (user == null || user.Access == UserAccess.Rejected || user.IsAdmin)
        {
            logger.LogWarning("Password sign-in refused: the review account is missing, rejected or an admin");
            throw Refused();
        }
        return new SessionSignInResult(user, new PasswordSignInView(ReturnTo.LocalOrHome(request.ReturnTo)));
    }

    private static RefusalException Refused()
        => new(StatusCodes.Status401Unauthorized, REFUSED_CODE, REFUSED_MESSAGE);
}
