using Agoda.IoC.Core;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The server's half of a local preview (C2): the template, a Draft token fixed to its version now, the draft page's
// address and the script. It stores nothing.
[RegisterPerRequest]
public class LocalPreviews(TemplatePicks picks, IRenderTokens tokens, IPublicUrls urls, PreviewScript script)
{
    public const string ROOT = "slideworks-previews";
    public const string NEW_PAGE = "new-page";

    public async Task<LocalPreview> PrepareAsync(string? templateRef, string? pageName, string? shortName, CancellationToken ct)
    {
        var template = await picks.PickAsync(templateRef, ct);
        var version = template.Version ?? 0;
        var token = tokens.Issue(DraftSubject.Of(template.Ref, version), RenderPurpose.Draft);
        var renderUrl = $"{urls.Base}/render/draft#token={token}&template={Uri.EscapeDataString(template.Ref)}&version={version}";
        var name = pageName ?? "New page";
        return new LocalPreview(
            template.Ref,
            template.Template.Label,
            renderUrl,
            (int)RenderTokens.LifetimeOf(RenderPurpose.Draft).TotalSeconds,
            $"{ROOT}/{shortName ?? NEW_PAGE}",
            script.Fill(renderUrl, name, template.Template.Label));
    }
}
