using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// IPlaybookVisibility over the database (SW-1430 C3, D3, D16, D17, D20). A switch is not an edit: the revision and the
// last-edit line stay as they were.
[RegisterPerRequest(For = typeof(IPlaybookVisibility))]
public sealed class PlaybookVisibility(AppDbContext db, IPlaybookAccess access, TimeProvider clock) : IPlaybookVisibility
{
    public async Task<PlaybookVisibilityView> SetAsync(ICurrentActor actor, string id, Visibility visibility, bool makePagesPublic)
    {
        // Named comes with its list, through the sharing routes; this switch knows Private and Public only.
        if (visibility == Visibility.Named)
        {
            throw new BadRequestException("visibility: must be private or public");
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        var seen = await access.FindVisibleAsync(actor, id) ?? throw new NotFoundException($"No playbook {id}.");
        if (!access.IsOwner(actor, seen))
        {
            throw PlaybookRefusedException.NotOwner();
        }
        var record = await db.Playbooks.SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null) ?? throw new NotFoundException($"No playbook {id}.");
        IReadOnlyList<PlaybookPageRef> made = [];
        if (visibility == Visibility.Public)
        {
            made = await MakePagesPublicAsync(record, makePagesPublic);
        }
        record.Visibility = visibility;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return new PlaybookVisibilityView(visibility, made);
    }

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

    // The owner's own private pages among the parts refuse the switch, or are made Public with it. Pages that are other
    // people's, deleted or already Public are not the owner's to change and never block (D2).
    private async Task<IReadOnlyList<PlaybookPageRef>> MakePagesPublicAsync(PlaybookRecord record, bool makePagesPublic)
    {
        var privatePages = await (
            from part in db.PlaybookParts
            join page in db.Pages on part.PageId equals page.Id
            where part.PlaybookId == record.Id && part.Kind == PlaybookPartKind.Page
                && page.OwnerId == record.OwnerId && page.DeletedAt == null && page.Visibility != Visibility.Public
            orderby part.Position
            select new PlaybookPageRef(page.Id, page.Name)).ToListAsync();
        privatePages = [.. privatePages.DistinctBy(p => p.Id)];
        if (privatePages.Count == 0)
        {
            return [];
        }
        if (!makePagesPublic)
        {
            throw new PlaybookRefusedException(PlaybookErrorCodes.PRIVATE_PAGES, null, PrivatePagesMessage.From([.. privatePages.Select(p => p.Name)]));
        }
        await PagePublishing.MakePublicAsync(db, record.OwnerId, [.. privatePages.Select(p => p.Id)], clock.GetUtcNow());
        return privatePages;
    }
}
