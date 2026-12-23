using Agoda.IoC.Core;
using SlideWorks.Core.Look;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The server's half of a local preview (C2): the template, a Draft token fixed to its version now, the draft page's
// address and the script. It stores nothing.
[RegisterPerRequest]
public class LocalPreviews(ICurrentActor actor, ITemplates templates, IRenderTokens tokens, IPublicUrls urls, PreviewScript script)
{
    public const string ROOT = "slideworks-previews";
    public const string NEW_PAGE = "new-page";

    public async Task<LocalPreview> PrepareAsync(string? templateRef, string? pageName, string? shortName, CancellationToken ct)
    {
        var template = await PickAsync(templateRef, ct);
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

    // The same pick, and the same refusal, as create_deck's: only a template the caller may pick is found.
    private async Task<ResolvedTemplate> PickAsync(string? templateRef, CancellationToken ct)
    {
        var pickable = await templates.ListForAsync(actor, ct);
        if (templateRef is null)
        {
            return pickable.Where(t => t.Template.IsDefault).OrderByDescending(t => t.BuiltIn).First();
        }
        return pickable.FirstOrDefault(t => string.Equals(t.Ref, templateRef, StringComparison.Ordinal))
            ?? throw new BadRequestException(LookRules.UnknownTemplate(templateRef));
    }
}
