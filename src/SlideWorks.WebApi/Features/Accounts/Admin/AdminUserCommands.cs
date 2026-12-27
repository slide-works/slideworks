using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.OAuth.Stores;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Accounts.Admin;

// The admin's changes to who may use the server (S5). Each maps the AccountChange to the API's errors and returns the
// refreshed page of the screen the admin was on. Revoke ends the person's agent tokens before and after the change: before, so a failure between
// the steps can't leave tokens that come back to life when they are approved again; after, for a redeem that landed in
// between.
[RegisterPerRequest]
public class AdminUserCommands(IUserAccounts accounts, IAgentTokens agentTokens, ICurrentActor actor, AdminUserViews views)
{
    private const string NOT_FOUND = "User not found";
    private const string LAST_ADMIN = "The last admin can't be removed";

    public Task<AdminUsersView> ListAsync(AdminUsersQuery query) => views.BuildAsync(query);

    public Task<AdminUsersView> ApproveAsync(Guid id, AdminUsersQuery query)
        => ChangeAsync(query, () => accounts.ApproveAsync(id, actor.PresenterId), "Only a pending or rejected person can be approved");

    public Task<AdminUsersView> RejectAsync(Guid id, AdminUsersQuery query)
        => ChangeAsync(query, () => accounts.RejectAsync(id, actor.PresenterId), "Only a pending person can be rejected");

    public Task<AdminUsersView> MakeAdminAsync(Guid id, AdminUsersQuery query)
        => ChangeAsync(query, () => accounts.MakeAdminAsync(id, actor.PresenterId), "Only an approved person who isn't an admin can be made an admin");

    public Task<AdminUsersView> RemoveAdminAsync(Guid id, AdminUsersQuery query)
        => ChangeAsync(query, () => accounts.RemoveAdminAsync(id, actor.PresenterId), "That person isn't an admin");

    // A refused revoke has no side effects: the refusals are checked first, then the agent tokens go, then the state
    // changes. The state change keeps its own atomic guard, so two admins revoking each other at once still leave one.
    public async Task<AdminUsersView> RevokeAsync(Guid id, AdminUsersQuery query)
    {
        const string NOT_ALLOWED = "Only an approved person can be revoked";
        var user = await accounts.FindAsync(id) ?? throw new NotFoundException(NOT_FOUND);
        if (user.Access != UserAccess.Approved)
        {
            throw new ConflictException(NOT_ALLOWED);
        }
        if (user.IsAdmin && await accounts.AdminCountAsync() == 1)
        {
            throw new ConflictException(LAST_ADMIN);
        }
        await agentTokens.RevokeAllForPresenterAsync(id);
        var view = await ChangeAsync(query, () => accounts.RevokeAsync(id, actor.PresenterId), NOT_ALLOWED);
        // Again, now that they're Rejected: a code redeemed between the first revoke and the change still saw them
        // Approved and was issued tokens, which approving them again would revive. Any redeem from here on is refused.
        await agentTokens.RevokeAllForPresenterAsync(id);
        return view;
    }

    private async Task<AdminUsersView> ChangeAsync(AdminUsersQuery query, Func<Task<AccountChange>> change, string notAllowed)
    {
        return await change() switch
        {
            AccountChange.Changed => await views.BuildAsync(query),
            AccountChange.NotFound => throw new NotFoundException(NOT_FOUND),
            AccountChange.LastAdmin => throw new ConflictException(LAST_ADMIN),
            AccountChange.NotAllowed => throw new ConflictException(notAllowed),
            var other => throw new InvalidOperationException($"Unknown account change {other}."),
        };
    }
}
