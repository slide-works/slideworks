using Agoda.IoC.Core;
using SlideWorks.Core.Look;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The same pick, and the same refusal, as create_deck's: only a template the caller may pick is found. Left out, the
// default template.
[RegisterPerRequest]
public class TemplatePicks(ICurrentActor actor, ITemplates templates)
{
    public async Task<ResolvedTemplate> PickAsync(string? templateRef, CancellationToken ct)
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
