using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory;

namespace SlideWorks.WebApi.Features.Playbooks;

// Which of these playbooks have this email on their list, by itself or through a live team: how a list and the editor tell
// "shared" from "public". It decides nobody's access, so pass only playbooks the reader can already open and doesn't own.
public static class PlaybookListQueries
{
    public static async Task<IReadOnlySet<string>> ListedAsync(AppDbContext db, IGroupMembership membership, string? email, IReadOnlyList<string> ids)
    {
        if (email is null || ids.Count == 0)
        {
            return new HashSet<string>();
        }
        var own = ViewerEmails.Normalize(email);
        var teams = membership.GroupIdsOf(own);
        var listed = await db.PlaybookPersonGrants.AsNoTracking()
            .Where(g => ids.Contains(g.PlaybookId) && g.RemovedAt == null && g.Email == own)
            .Select(g => g.PlaybookId)
            .Union(db.PlaybookGroupGrants.AsNoTracking()
                .Where(g => ids.Contains(g.PlaybookId) && g.RemovedAt == null && teams.Contains(g.GroupId))
                .Select(g => g.PlaybookId))
            .ToListAsync();
        return listed.ToHashSet();
    }
}
