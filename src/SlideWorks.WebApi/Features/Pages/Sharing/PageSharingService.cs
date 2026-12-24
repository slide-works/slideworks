using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Features.Sharing.Lists;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Sharing;

// GET and PUT /api/pages/{id}/sharing (C8), for the owner: someone who can only see the page is refused as not its owner,
// anyone else gets 404. The list is kept at every level and gives access at Public and Named (PageAccess). A save runs in
// IShareList's order, and a change that needs Confirm and lacks it writes nothing.
[RegisterPerRequest]
public sealed class PageSharingService(
    AppDbContext db,
    ICurrentActor actor,
    IPageAccess access,
    IShareList shareList,
    IShareGuard guard,
    IShareRecipients recipients,
    IShareNotifier notifier,
    IGroupMembership membership,
    IDirectoryStatus directoryStatus,
    IAvatars avatars,
    IPublicUrls urls,
    TimeProvider clock)
{
    public const string EVERYONE_INVALID = "everyone: a page can't let everyone edit it";

    public async Task<ItemSharingView> GetAsync(string id) => await ViewAsync(await OwnedAsync(id));

    public async Task<ItemSharingResult> UpdateAsync(string id, ItemSharingUpdate update)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync($"page:{id}");
        var page = await OwnedAsync(id);
        // A page is reused in other people's playbooks, so it has no "everyone can edit" (D16).
        if (update.Everyone == Features.Sharing.DeckViewerAccess.Write)
        {
            throw new BadRequestException(EVERYONE_INVALID);
        }
        var people = await db.PagePersonGrants.Where(g => g.PageId == id).ToListAsync();
        var teams = await db.PageGroupGrants.Where(g => g.PageId == id).ToListAsync();
        var check = await shareList.CheckAsync(update.People, update.Teams, actor.Email, LivePeople(people), LiveTeams(teams));
        var plan = await PageLevelChange.PlanAsync(
            db, membership, page, update.Level, [.. check.People.Select(p => p.Email)], [.. check.Teams.Select(t => t.Id)]);
        if (plan.NeedsConfirm && !update.Confirm)
        {
            return new ItemSharingResult(false, plan.OthersLosing, plan.Names, await ViewAsync(page));
        }

        var owner = page.OwnerId;
        if (check.AddedEmails.Count > 0)
        {
            await guard.AdmitAsync(owner, check.AddedEmails);
        }
        var now = clock.GetUtcNow();
        PageLevelChange.Apply(page, update.Level, plan, now);
        WritePeople(id, people, check.People, now);
        WriteTeams(id, teams, check.Teams, now);
        await db.SaveChangesAsync();
        await recipients.RecordAsync(owner, id, check.AddedEmails);
        await transaction.CommitAsync();

        if (check.AddedEmails.Count > 0)
        {
            await notifier.QueueAsync(new ShareNotice(ShareKind.Page, id, owner, check.AddedEmails));
        }
        return new ItemSharingResult(true, plan.OthersLosing, plan.Names, await ViewAsync(page));
    }

    // The tracked row of the caller's own page.
    private async Task<PageRecord> OwnedAsync(string id)
    {
        var seen = await access.FindVisibleAsync(actor, id) ?? throw PageRefusals.NotFound(id);
        if (!access.IsOwner(actor, seen))
        {
            throw PageRefusals.NotOwner();
        }
        return await db.Pages.SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null) ?? throw PageRefusals.NotFound(id);
    }

    // Someone taken off keeps their row with RemovedAt set; one who comes back starts again.
    private void WritePeople(string pageId, IReadOnlyList<PagePersonGrant> rows, IReadOnlyList<SharePerson> next, DateTimeOffset now)
    {
        var wanted = next.ToDictionary(p => p.Email, p => p.Access, StringComparer.Ordinal);
        foreach (var row in rows)
        {
            if (!wanted.TryGetValue(row.Email, out var level))
            {
                row.RemovedAt ??= now;
                continue;
            }
            if (row.RemovedAt != null)
            {
                row.RemovedAt = null;
                row.AddedAt = now;
            }
            row.Access = level;
        }
        var had = rows.Select(r => r.Email).ToHashSet(StringComparer.Ordinal);
        db.PagePersonGrants.AddRange(next.Where(p => !had.Contains(p.Email))
            .Select(p => new PagePersonGrant { PageId = pageId, Email = p.Email, Access = p.Access, AddedAt = now }));
    }

    private void WriteTeams(string pageId, IReadOnlyList<PageGroupGrant> rows, IReadOnlyList<ShareTeam> next, DateTimeOffset now)
    {
        var wanted = next.ToDictionary(t => t.Id, StringComparer.Ordinal);
        foreach (var row in rows)
        {
            if (!wanted.TryGetValue(row.GroupId, out var team))
            {
                row.RemovedAt ??= now;
                continue;
            }
            if (row.RemovedAt != null)
            {
                row.RemovedAt = null;
                row.AddedAt = now;
            }
            row.Access = team.Access;
            row.MembersWhenShared = team.MembersWhenShared;
        }
        var had = rows.Select(r => r.GroupId).ToHashSet(StringComparer.Ordinal);
        db.PageGroupGrants.AddRange(next.Where(t => !had.Contains(t.Id))
            .Select(t => new PageGroupGrant { PageId = pageId, GroupId = t.Id, Access = t.Access, MembersWhenShared = t.MembersWhenShared, AddedAt = now }));
    }

    private static List<SharePerson> LivePeople(IEnumerable<PagePersonGrant> rows)
        => [.. rows.Where(g => g.RemovedAt == null).Select(g => new SharePerson(g.Email, g.Access))];

    private static List<ShareTeam> LiveTeams(IEnumerable<PageGroupGrant> rows)
        => [.. rows.Where(g => g.RemovedAt == null).Select(g => new ShareTeam(g.GroupId, g.Access, g.MembersWhenShared))];

    private async Task<ItemSharingView> ViewAsync(PageRecord page)
    {
        var people = await db.PagePersonGrants.AsNoTracking().Where(g => g.PageId == page.Id).ToListAsync();
        var teams = await db.PageGroupGrants.AsNoTracking().Where(g => g.PageId == page.Id).ToListAsync();
        var list = await shareList.RowsAsync(LivePeople(people), LiveTeams(teams));
        var owner = await db.Users.AsNoTracking().SingleAsync(u => u.Id == page.OwnerId);
        return new ItemSharingView(
            page.Visibility, Everyone: null, list.People, list.Teams, await directoryStatus.ViewAsync(),
            new SharingOwnerView(owner.Email, owner.Name, avatars.For(owner)),
            $"{urls.Base}/playbooks/pages/{page.Id}", new Uri(urls.Base).Host, PrivatePages: []);
    }
}
