using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Features.Templates.Layouts;
using SlideWorks.WebApi.Features.Templates.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Templates.Mcp;

// The custom layouts of a draft as the template tools answer them, with the page a person approves each on. The caller has
// checked who owns the template.
[RegisterPerRequest]
public class TemplateLayoutLinks(ITemplateLayouts layouts, IPublicUrls urls)
{
    public const string LAYOUTS_CHECK = "layouts";

    public async Task<IReadOnlyList<TemplateLayoutInfo>> ListAsync(string templateId)
        => [.. (await layouts.ForVersionAsync(templateId, TemplateVersion.DRAFT, CancellationToken.None))
            .Select(l => new TemplateLayoutInfo(l.Layout.Name, l.AssetId, l.Approved, TemplateUrls.Layout(urls, templateId, l.Layout.Name)))];

    // The checklist, its layouts row saying where each layout that waits is approved.
    public async Task<IReadOnlyList<TemplateCheck>> ChecksAsync(TemplateEditorView view)
    {
        var checks = TemplateChecks.Of(view);
        if (checks.All(check => check.Ok || check.Check != LAYOUTS_CHECK))
        {
            return checks;
        }

        var ask = await AskAsync(view.Id);
        return [.. checks.Select(check => check.Check == LAYOUTS_CHECK ? check with { Detail = $"{check.Detail}{ask}" } : check)];
    }

    // " Ask a person to review: <url>, <url>", or nothing when no layout waits.
    public async Task<string> AskAsync(string templateId)
    {
        var waiting = (await ListAsync(templateId)).Where(layout => !layout.Approved).Select(layout => layout.ReviewUrl).ToList();
        return waiting.Count == 0 ? "" : $" Ask a person to review: {string.Join(", ", waiting)}";
    }
}
