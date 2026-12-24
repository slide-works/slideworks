using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory;

namespace SlideWorks.WebApi.Features.Pages.Sharing;

// The one rule for changing a page's level, for the visibility route and the sharing PUT. Only going Public and leaving
// Public need a confirmation. Leaving it also makes the owner's public playbooks that use the page private.
public static class PageLevelChange
{
    // emails and teamIds are the page's list as it will be; they only matter when next is Named.
    public static async Task<PageLevelPlan> PlanAsync(
        AppDbContext db,
        IGroupMembership membership,
        PageRecord page,
        Visibility next,
        IReadOnlyCollection<string> emails,
        IReadOnlyCollection<string> teamIds)
    {
        var uses = await PageUsage.ShownAsync(db, membership, [page.Id]);
        var others = uses.Where(u => u.PlaybookOwnerId != page.OwnerId).ToList();
        var losing = next switch
        {
            Visibility.Public => 0,
            Visibility.Named => await UnlistedAsync(db, membership, others, emails, teamIds),
            _ => others.Count,
        };
        List<PlaybookRecord> madePrivate = [];
        if (page.Visibility == Visibility.Public && next != Visibility.Public)
        {
            var ownPublic = uses.Where(u => u.PlaybookOwnerId == page.OwnerId && u.PlaybookVisibility == Visibility.Public).Select(u => u.PlaybookId).ToList();
            madePrivate = await db.Playbooks.Where(p => ownPublic.Contains(p.Id)).OrderBy(p => p.Name).ToListAsync();
        }
        var needsConfirm = next != page.Visibility && (next == Visibility.Public || page.Visibility == Visibility.Public);
        return new PageLevelPlan(losing, madePrivate, needsConfirm);
    }

    // page must be tracked. The caller saves.
    public static void Apply(PageRecord page, Visibility next, PageLevelPlan plan, DateTimeOffset now)
    {
        // VisibilityChangedAt says when a page last went to or left Public (C10), not Private to Named or back.
        if (next != page.Visibility && (next == Visibility.Public || page.Visibility == Visibility.Public))
        {
            page.VisibilityChangedAt = now;
        }
        page.Visibility = next;
        foreach (var playbook in plan.MadePrivate)
        {
            playbook.Visibility = Visibility.Private;
        }
    }

    // How many of these uses belong to someone the new list doesn't name.
    private static async Task<int> UnlistedAsync(
        AppDbContext db,
        IGroupMembership membership,
        IReadOnlyList<PageUse> uses,
        IReadOnlyCollection<string> emails,
        IReadOnlyCollection<string> teamIds)
    {
        if (uses.Count == 0)
        {
            return 0;
        }
        var ownerIds = uses.Select(u => u.PlaybookOwnerId).Distinct().ToList();
        var owners = await db.Users.AsNoTracking().Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => ViewerEmails.Normalize(u.Email));
        var addresses = owners.Values.ToList();
        var inTeams = await membership.Members
            .Where(m => teamIds.Contains(m.GroupId) && addresses.Contains(m.Email))
            .Select(m => m.Email)
            .ToListAsync();
        var listed = emails.Concat(inTeams).ToHashSet(StringComparer.Ordinal);
        return uses.Count(u => !listed.Contains(owners[u.PlaybookOwnerId]));
    }
}
