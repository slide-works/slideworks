using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing.Views;

namespace SlideWorks.WebApi.Features.Sharing;

// The live grants of playbooks and pages, counted for their owner's lists. It decides nobody's access.
public static class SharingCountQueries
{
    public static async Task<IReadOnlyDictionary<string, SharingCounts>> PlaybooksAsync(AppDbContext db, IReadOnlyCollection<string> ids)
    {
        var people = await db.PlaybookPersonGrants.AsNoTracking()
            .Where(g => ids.Contains(g.PlaybookId) && g.RemovedAt == null)
            .GroupBy(g => g.PlaybookId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Count);
        var teams = await (
                from grant in db.PlaybookGroupGrants.AsNoTracking()
                join team in db.DirectoryGroups on grant.GroupId equals team.Id
                where ids.Contains(grant.PlaybookId) && grant.RemovedAt == null && team.DeletedAt == null
                group grant by grant.PlaybookId into byItem
                select new { byItem.Key, Count = byItem.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Count);
        return ids.Distinct().ToDictionary(id => id, id => new SharingCounts(people.GetValueOrDefault(id), teams.GetValueOrDefault(id)));
    }

    public static async Task<IReadOnlyDictionary<string, SharingCounts>> PagesAsync(AppDbContext db, IReadOnlyCollection<string> ids)
    {
        var people = await db.PagePersonGrants.AsNoTracking()
            .Where(g => ids.Contains(g.PageId) && g.RemovedAt == null)
            .GroupBy(g => g.PageId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Count);
        var teams = await (
                from grant in db.PageGroupGrants.AsNoTracking()
                join team in db.DirectoryGroups on grant.GroupId equals team.Id
                where ids.Contains(grant.PageId) && grant.RemovedAt == null && team.DeletedAt == null
                group grant by grant.PageId into byItem
                select new { byItem.Key, Count = byItem.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Count);
        return ids.Distinct().ToDictionary(id => id, id => new SharingCounts(people.GetValueOrDefault(id), teams.GetValueOrDefault(id)));
    }
}
