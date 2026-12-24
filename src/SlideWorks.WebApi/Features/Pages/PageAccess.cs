using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages;

// C9. The owner may do anything, and at Private nobody else gets in, whatever grants exist. At Public any approved person
// views. At Public and Named a person on the list, by email or through a live team, views, and edits with Can edit; the
// higher access wins. A page has no "everyone can edit" (D16).
[RegisterPerRequest(For = typeof(IPageAccess))]
public sealed class PageAccess(AppDbContext db, IGroupMembership membership) : IPageAccess
{
    public async Task<PageRecord?> FindVisibleAsync(ICurrentActor actor, string id)
        => await VisibleTo(actor).AsNoTracking().SingleOrDefaultAsync(p => p.Id == id);

    public IQueryable<PageRecord> VisibleTo(ICurrentActor actor)
    {
        var me = actor.PresenterId;
        var email = actor.Email is { } own ? ViewerEmails.Normalize(own) : null;
        var teams = membership.GroupIdsOf(email);
        return db.Pages.Where(p => p.DeletedAt == null && me != null
            && (p.OwnerId == me
                || p.Visibility == Visibility.Public
                || (p.Visibility == Visibility.Named
                    && (db.PagePersonGrants.Any(g => g.PageId == p.Id && g.RemovedAt == null && g.Email == email)
                        || db.PageGroupGrants.Any(g => g.PageId == p.Id && g.RemovedAt == null && teams.Contains(g.GroupId))))));
    }

    public bool IsOwner(ICurrentActor actor, PageRecord page)
        => actor.PresenterId is { } me && me == page.OwnerId && page.DeletedAt is null;

    public async Task<bool> CanEditAsync(ICurrentActor actor, PageRecord page)
    {
        if (IsOwner(actor, page))
        {
            return true;
        }
        if (actor.PresenterId is null)
        {
            return false;
        }
        var email = actor.Email is { } own ? ViewerEmails.Normalize(own) : null;
        var teams = membership.GroupIdsOf(email);
        return await db.Pages.AnyAsync(p => p.Id == page.Id && p.DeletedAt == null && p.Visibility != Visibility.Private
            && (db.PagePersonGrants.Any(g => g.PageId == p.Id && g.RemovedAt == null && g.Access == DeckViewerAccess.Write && g.Email == email)
                || db.PageGroupGrants.Any(g => g.PageId == p.Id && g.RemovedAt == null && g.Access == DeckViewerAccess.Write && teams.Contains(g.GroupId))));
    }
}
