using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Backups.Mcp;

// The agent's presenter must be an approved admin, read from the user row each call, so a presenter demoted after the token
// was issued is refused. ICurrentActor.IsAdmin is false for every agent and is not used.
public static class BackupToolAccess
{
    public const string ADMIN_ONLY = "Only an admin's agent can see or start backups.";

    public static async Task RequireAdminAsync(ICurrentActor actor, IUserAccounts accounts)
    {
        var presenter = actor.PresenterId is { } id ? await accounts.FindAsync(id) : null;
        if (presenter is not { IsAdmin: true, Access: UserAccess.Approved })
        {
            throw new BadRequestException(ADMIN_ONLY);
        }
    }
}
