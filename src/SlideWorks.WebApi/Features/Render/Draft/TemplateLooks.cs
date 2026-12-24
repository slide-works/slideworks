using Agoda.IoC.Core;
using SlideWorks.Core.Look;
using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The look a deck made now on a template would have, from a deck that is never stored. A local preview and a local picture
// both draw with it.
[RegisterPerRequest]
public class TemplateLooks(IPaletteCatalogue palettes, IDeckLooks looks, TimeProvider clock)
{
    private const string DRAFT_ID = "draft";

    public LookView Of(ResolvedTemplate template)
    {
        var catalogues = ResolvedCatalogues.For(palettes, template);
        var resolved = new LookRules(catalogues.Templates, catalogues.Palettes).Resolve(template.Ref, null);
        if (resolved.Error is not null)
        {
            throw new BadRequestException(resolved.Error);
        }
        var deck = new Deck
        {
            Id = DRAFT_ID,
            Slug = DRAFT_ID,
            Title = DRAFT_ID,
            PartsJson = "[]",
            Template = template.Ref,
            TemplateVersion = template.Version,
            Palette = resolved.Palette!.Name,
            Draft = resolved.Template!.Chrome.Draft,
            UpdatedAt = clock.GetUtcNow(),
        };
        return looks.Of(deck, template);
    }
}
