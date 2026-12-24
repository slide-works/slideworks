using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Sharing;

// The pages whose share list names the caller, by email or through a live team. It only sorts pages the caller can already
// see into "shared" and "public"; who can open a page is IPageAccess's to say, since a Private page's list gives nothing.
public static class PageListed
{
    public static IQueryable<string> IdsFor(AppDbContext db, IGroupMembership membership, ICurrentActor actor)
    {
        var email = actor.Email is { } own ? ViewerEmails.Normalize(own) : null;
        var teams = membership.GroupIdsOf(email);
        return db.PagePersonGrants.Where(g => g.RemovedAt == null && g.Email == email).Select(g => g.PageId)
            .Concat(db.PageGroupGrants.Where(g => g.RemovedAt == null && teams.Contains(g.GroupId)).Select(g => g.PageId));
    }
}
