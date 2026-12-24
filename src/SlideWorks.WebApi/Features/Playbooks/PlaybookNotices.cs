using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// IPlaybookNotices over the database.
[RegisterPerRequest(For = typeof(IPlaybookNotices))]
public sealed class PlaybookNotices(AppDbContext db, TimeProvider clock) : IPlaybookNotices
{
    public async Task<PlaybookNoticeView?> NoticeAsync(ICurrentActor actor)
    {
        if (actor.PresenterId is not { } me)
        {
            return null;
        }
        var rows = await (
            from change in db.PlaybookVisibilityChanges
            join playbook in db.Playbooks on change.PlaybookId equals playbook.Id
            where change.OwnerId == me && change.DismissedAt == null && playbook.DeletedAt == null
            orderby playbook.Name
            select new PlaybookNoticeRow(playbook.Name, change.WasAccess, change.NamedCount)).ToListAsync();
        return rows.Count == 0 ? null : new PlaybookNoticeView(PlaybookNoticeText.Lines(rows));
    }

    public async Task DismissNoticeAsync(ICurrentActor actor)
    {
        if (actor.PresenterId is not { } me)
        {
            return;
        }
        var now = clock.GetUtcNow();
        var rows = await db.PlaybookVisibilityChanges.Where(c => c.OwnerId == me && c.DismissedAt == null).ToListAsync();
        foreach (var row in rows)
        {
            row.DismissedAt = now;
        }
        await db.SaveChangesAsync();
    }
}
