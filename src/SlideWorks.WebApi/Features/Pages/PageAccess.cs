using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages;

[RegisterPerRequest(For = typeof(IPageAccess))]
public sealed class PageAccess(AppDbContext db) : IPageAccess
{
    public async Task<PageRecord?> FindVisibleAsync(ICurrentActor actor, string id)
        => await VisibleTo(actor).AsNoTracking().SingleOrDefaultAsync(p => p.Id == id);

    public IQueryable<PageRecord> VisibleTo(ICurrentActor actor)
    {
        var me = actor.PresenterId;
        return db.Pages.Where(p => p.DeletedAt == null && (p.Visibility == Visibility.Public || (me != null && p.OwnerId == me)));
    }

    public bool IsOwner(ICurrentActor actor, PageRecord page)
        => actor.PresenterId is { } me && me == page.OwnerId && page.DeletedAt is null;

    public Task<bool> CanEditAsync(ICurrentActor actor, PageRecord page) => Task.FromResult(IsOwner(actor, page));
}
