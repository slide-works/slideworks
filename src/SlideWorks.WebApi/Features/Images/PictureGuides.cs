using Agoda.IoC.Core;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Images;

// image_guide for one kind (C7): the kind's Markdown, then draw.mjs filled in with the look and a Draft token fixed to the
// template version the picture is drawn on. Nothing is stored or logged.
[RegisterPerRequest]
public class PictureGuides(
    IPictureTexts texts,
    DrawScript script,
    TemplatePicks picks,
    TemplateLooks templateLooks,
    IDeckLooks deckLooks,
    ITemplates templates,
    IDeckAccess access,
    AppDbContext db,
    ICurrentActor actor,
    IRenderTokens tokens,
    IPublicUrls urls)
{
    public async Task<PictureGuide> GuideAsync(string kind, string? deckId, string? templateRef, CancellationToken ct)
    {
        if (!PictureKinds.Names.Contains(kind, StringComparer.Ordinal))
        {
            throw new BadRequestException($"kind: no picture called '{kind}'. Use one of: {string.Join(", ", PictureKinds.Names)}");
        }
        var text = texts.TextOf(kind) ?? throw new InvalidOperationException($"contracts/pictures/{kind}.md is not embedded in the WebApi assembly.");
        if (deckId is not null && templateRef is not null)
        {
            throw new BadRequestException("Give deck or template, not both");
        }

        ResolvedTemplate template;
        LookView look;
        if (deckId is not null)
        {
            if (!await access.CanEditAsync(deckId, actor))
            {
                throw new NotFoundException(DeckReader.NOT_FOUND);
            }
            var deck = await db.RequireDeckAsync(deckId, tracking: false);
            template = await templates.ForDeckAsync(deck, ct);
            look = deckLooks.Of(deck, template);
        }
        else
        {
            template = await picks.PickAsync(templateRef, ct);
            look = templateLooks.Of(template);
        }

        var version = template.Version ?? 0;
        var token = tokens.Issue(DraftSubject.Of(template.Ref, version), RenderPurpose.Draft);
        var drawUrl = $"{urls.Base}/render/picture#token={token}&template={Uri.EscapeDataString(template.Ref)}&version={version}";
        return new PictureGuide(
            text,
            script.Fill(drawUrl, look),
            (int)RenderTokens.LifetimeOf(RenderPurpose.Draft).TotalSeconds);
    }
}
