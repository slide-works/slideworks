using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Accounts.Admin;

// Builds one page of the admin-users screen (S5) from IUserAccounts, in its list order, with labels formatted by IDisplayDates.
[RegisterPerRequest]
public class AdminUserViews(IUserAccounts accounts, ICurrentActor actor, IDisplayDates dates, IAvatars avatars)
{
    private const int PAGE_SIZE = 50;

    public async Task<AdminUsersView> BuildAsync(AdminUsersQuery query)
    {
        var page = await accounts.PageAsync(query.Q, query.Page, PAGE_SIZE);
        var users = page.Users;
        var names = await accounts.NamesAsync(users.Select(u => u.AccessChangedBy).OfType<Guid>().Distinct().ToList());
        var rows = users.Select(u => new AdminUserRow(
            u.Id,
            u.Name,
            u.Email,
            u.PictureUrl,
            avatars.For(u),
            u.Access.ToString().ToLowerInvariant(),
            u.IsAdmin,
            u.Id == actor.PresenterId,
            dates.Ago(u.CreatedAt),
            u.AccessChangedAt is { } changedAt ? dates.Ago(changedAt) : null,
            u.AccessChangedBy is { } by && names.TryGetValue(by, out var name) ? name : null)).ToList();
        return new AdminUsersView(
            rows,
            PendingCount: await accounts.PendingCountAsync(),
            AdminCount: await accounts.AdminCountAsync(),
            page.Total,
            page.Page,
            PAGE_SIZE);
    }
}
