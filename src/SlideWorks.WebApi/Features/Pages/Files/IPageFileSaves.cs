using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Files;

// The writes to a page's files that go with a write to the page. Both run inside the caller's transaction, which holds the
// page's lock or has just made the page.
public interface IPageFileSaves
{
    // fileIds is the page's whole list, in order: files already on it stay, unattached uploads of the actor's join it, and
    // files left out are soft-deleted.
    Task SetAsync(ICurrentActor actor, string pageId, IReadOnlyList<string> fileIds);

    // Copies the live files of one page to another, with new ids and new blobs, as the actor's.
    Task CopyAsync(ICurrentActor actor, string fromPageId, string toPageId);
}
