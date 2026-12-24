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
        var text = TextOf(kind);
        var (template, look) = await FindLookAsync(deckId, templateRef, ct);

        var version = template.Version ?? 0;
        var token = tokens.Issue(DraftSubject.Of(template.Ref, version), RenderPurpose.Draft);
        var drawUrl = $"{urls.Base}/render/picture#token={token}&template={Uri.EscapeDataString(template.Ref)}&version={version}";
        return new PictureGuide(
            text,
            script.Fill(drawUrl, look),
            (int)RenderTokens.LifetimeOf(RenderPurpose.Draft).TotalSeconds);
    }

    // The kind's Markdown. BadRequestException for a name that is no kind.
    public string TextOf(string kind)
    {
        if (!PictureKinds.Names.Contains(kind, StringComparer.Ordinal))
        {
            throw new BadRequestException($"kind: no picture called '{kind}'. Use one of: {string.Join(", ", PictureKinds.Names)}");
        }
        return texts.TextOf(kind) ?? throw new InvalidOperationException($"contracts/pictures/{kind}.md is not embedded in the WebApi assembly.");
    }

    // The template a picture is drawn on and its look: the deck's, which the caller must be able to edit, or a template's,
    // the default one when neither is named.
    public async Task<PictureLook> FindLookAsync(string? deckId, string? templateRef, CancellationToken ct)
    {
        if (deckId is not null && templateRef is not null)
        {
            throw new BadRequestException("Give deck or template, not both");
        }
        if (deckId is null)
        {
            var picked = await picks.PickAsync(templateRef, ct);
            return new PictureLook(picked, templateLooks.Of(picked));
        }
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        var deck = await db.RequireDeckAsync(deckId, tracking: false);
        var template = await templates.ForDeckAsync(deck, ct);
        return new PictureLook(template, deckLooks.Of(deck, template));
    }
}
