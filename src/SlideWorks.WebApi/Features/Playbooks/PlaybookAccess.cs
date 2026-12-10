using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

[RegisterPerRequest(For = typeof(IPlaybookAccess))]
public sealed class PlaybookAccess(AppDbContext db) : IPlaybookAccess
{
    public async Task<PlaybookRecord?> FindVisibleAsync(ICurrentActor actor, string id)
    {
        var email = actor.Email is { } own ? ViewerEmails.Normalize(own) : null;
        return await VisibleTo(actor, email).AsNoTracking().SingleOrDefaultAsync(p => p.Id == id);
    }

    public IQueryable<PlaybookRecord> VisibleTo(ICurrentActor actor, string? normalizedEmail)
    {
        var me = actor.PresenterId;
        var email = normalizedEmail;
        // Viewer rows are stored lower-case (ViewerEmails.Normalize), so the comparison is exact.
        var shared = db.PlaybookViewers.Where(v => v.Email == email).Select(v => v.PlaybookId);
        return db.Playbooks.Where(p => p.DeletedAt == null
            && ((me != null && p.OwnerId == me)
                || (email != null && (p.Access == DeckSharing.Named || p.Access == DeckSharing.Link) && shared.Contains(p.Id))));
    }

    public bool CanEdit(ICurrentActor actor, PlaybookRecord playbook)
        => actor.PresenterId is { } me && me == playbook.OwnerId && playbook.DeletedAt is null;
}
