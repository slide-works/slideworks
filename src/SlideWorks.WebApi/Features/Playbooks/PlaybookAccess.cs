using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// C9. The owner may do anything, and at Private nobody else gets in, whatever grants exist. At Public any approved person
// views, and edits when EveryoneCanEdit is on. At Public and Named a person on the list, by email or through a live team,
// views, and edits with Can edit; the higher access wins. The old PlaybookViewers rows and Access column are never read.
[RegisterPerRequest(For = typeof(IPlaybookAccess))]
public sealed class PlaybookAccess(AppDbContext db, IGroupMembership membership) : IPlaybookAccess
{
    public async Task<PlaybookRecord?> FindVisibleAsync(ICurrentActor actor, string id)
        => await VisibleTo(actor).AsNoTracking().SingleOrDefaultAsync(p => p.Id == id);

    public IQueryable<PlaybookRecord> VisibleTo(ICurrentActor actor)
    {
        var me = actor.PresenterId;
        var email = actor.Email is { } own ? ViewerEmails.Normalize(own) : null;
        var teams = membership.GroupIdsOf(email);
        return db.Playbooks.Where(p => p.DeletedAt == null && me != null
            && (p.OwnerId == me
                || p.Visibility == Visibility.Public
                || (p.Visibility == Visibility.Named
                    && (db.PlaybookPersonGrants.Any(g => g.PlaybookId == p.Id && g.RemovedAt == null && g.Email == email)
                        || db.PlaybookGroupGrants.Any(g => g.PlaybookId == p.Id && g.RemovedAt == null && teams.Contains(g.GroupId))))));
    }

    public bool IsOwner(ICurrentActor actor, PlaybookRecord playbook)
        => actor.PresenterId is { } me && me == playbook.OwnerId && playbook.DeletedAt is null;

    public async Task<bool> CanEditAsync(ICurrentActor actor, PlaybookRecord playbook)
    {
        if (IsOwner(actor, playbook))
        {
            return true;
        }
        if (actor.PresenterId is null)
        {
            return false;
        }
        var approved = actor.Access == UserAccess.Approved;
        var email = actor.Email is { } own ? ViewerEmails.Normalize(own) : null;
        var teams = membership.GroupIdsOf(email);
        return await db.Playbooks.AnyAsync(p => p.Id == playbook.Id && p.DeletedAt == null && p.Visibility != Visibility.Private
            && ((approved && p.Visibility == Visibility.Public && p.EveryoneCanEdit)
                || db.PlaybookPersonGrants.Any(g => g.PlaybookId == p.Id && g.RemovedAt == null && g.Access == DeckViewerAccess.Write && g.Email == email)
                || db.PlaybookGroupGrants.Any(g => g.PlaybookId == p.Id && g.RemovedAt == null && g.Access == DeckViewerAccess.Write && teams.Contains(g.GroupId))));
    }
}
