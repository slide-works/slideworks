using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

[RegisterPerRequest(For = typeof(IPlaybookAccess))]
public sealed class PlaybookAccess(AppDbContext db) : IPlaybookAccess
{
    public async Task<PlaybookRecord?> FindVisibleAsync(ICurrentActor actor, string id)
        => await VisibleTo(actor).AsNoTracking().SingleOrDefaultAsync(p => p.Id == id);

    public IQueryable<PlaybookRecord> VisibleTo(ICurrentActor actor)
    {
        var me = actor.PresenterId;
        return db.Playbooks.Where(p => p.DeletedAt == null && (p.Visibility == Visibility.Public || (me != null && p.OwnerId == me)));
    }

    public bool IsOwner(ICurrentActor actor, PlaybookRecord playbook)
        => actor.PresenterId is { } me && me == playbook.OwnerId && playbook.DeletedAt is null;

    public Task<bool> CanEditAsync(ICurrentActor actor, PlaybookRecord playbook) => Task.FromResult(IsOwner(actor, playbook));
}
