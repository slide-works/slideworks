using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Pages;

// How the server words a page that isn't there for the caller, and one they can see but may not change.
public static class PageRefusals
{
    public static NotFoundException NotFound(string id) => new($"No page {id}.");

    public static PageRefusedException NotOwner()
        => new(PageErrorCodes.NOT_OWNER, null, "Only the owner can change this page. Duplicate it to make your own copy.");
}
