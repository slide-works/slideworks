using System.Globalization;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// What a try_page call previews, whoever draws it: the saved page it names, if any, once its text is checked. Candidates
// is set instead when the short name matches more than one page.
public sealed record TryPageTarget(PageEditorView? Page, IReadOnlyList<PageCandidate>? Candidates)
{
    public static async Task<TryPageTarget> FindAsync(IPageQueries pages, ICurrentActor actor, string? page, string? text)
    {
        if (page is null && text is null)
        {
            throw new BadRequestException("page: give a page, text, or both");
        }
        CheckText(text);
        if (page is null)
        {
            return new TryPageTarget(null, null);
        }

        var resolution = await pages.ResolveAsync(actor, page);
        return resolution.Page is null
            ? new TryPageTarget(null, PageTarget.CandidatesOf(resolution))
            : new TryPageTarget(resolution.Page, null);
    }

    // The same words a page save refuses text with.
    private static void CheckText(string? text)
    {
        if (text is null)
        {
            return;
        }
        if (string.IsNullOrWhiteSpace(text))
        {
            throw new PageRefusedException(PageErrorCodes.TEXT_INVALID, "text", "The text is empty.");
        }
        if (text.Length > PageLimits.TEXT_MAX)
        {
            throw new PageRefusedException(PageErrorCodes.TEXT_INVALID, "text", $"The text is {text.Length.ToString("N0", CultureInfo.InvariantCulture)} characters. The limit is 50,000.");
        }
    }
}
