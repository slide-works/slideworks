using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages.Data;

namespace SlideWorks.WebApi.Features.Pages;

// Makes pages public inside the caller's transaction (SW-1430 C1): a playbook save with makePagesPublic and the playbook's
// visibility switch both call it.
public static class PagePublishing
{
    // Sets Public and VisibilityChangedAt on the owner's live Private and Named pages among pageIds, and returns them. Other people's
    // pages, public pages and deleted pages are left alone. It does not bump the revision (D17).
    public static async Task<IReadOnlyList<PageRecord>> MakePublicAsync(
        AppDbContext db, Guid ownerId, IReadOnlyCollection<string> pageIds, DateTimeOffset now)
    {
        var pages = await db.Pages
            .Where(p => p.OwnerId == ownerId && p.DeletedAt == null && p.Visibility != Visibility.Public && pageIds.Contains(p.Id))
            .ToListAsync();
        foreach (var page in pages)
        {
            page.Visibility = Visibility.Public;
            page.VisibilityChangedAt = now;
        }
        await db.SaveChangesAsync();
        return pages;
    }
}
