using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;

namespace SlideWorks.WebApi.Features.Playbooks.Sharing;

// The pages that stop a playbook going Public, for the visibility switch and the sharing dialog (C8): the playbook owner's
// own live pages among its parts that aren't Public, so Private and Named ones alike. Other people's pages, deleted ones and
// pages in other playbooks are never in it, so publishing exactly these publishes nothing else.
public static class PlaybookPrivatePages
{
    // Once each, in part order.
    public static async Task<IReadOnlyList<PlaybookPageRef>> OfAsync(AppDbContext db, PlaybookRecord playbook)
    {
        var pages = await (
            from part in db.PlaybookParts
            join page in db.Pages on part.PageId equals page.Id
            where part.PlaybookId == playbook.Id && part.Kind == PlaybookPartKind.Page
                && page.OwnerId == playbook.OwnerId && page.DeletedAt == null && page.Visibility != Visibility.Public
            orderby part.Position
            select new PlaybookPageRef(page.Id, page.Name)).ToListAsync();
        return [.. pages.DistinctBy(p => p.Id)];
    }

    // The private_pages refusal that names them.
    public static PlaybookRefusedException Refusal(IReadOnlyList<PlaybookPageRef> pages)
        => new(PlaybookErrorCodes.PRIVATE_PAGES, null, PrivatePagesMessage.From([.. pages.Select(p => p.Name)]));
}
