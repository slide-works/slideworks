using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Rendering;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Render.Mcp;
using SlideWorks.WebApi.Features.Render.Server;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Render;

// preview_deck (L7, D21): the owner's deck only (anyone else gets "Deck not found"). One Preview token covers every
// slide's URL (one template with {slide} in it, D26), carried in the fragment. The server also renders each slide and
// attaches the PNG, so a caller who can reach this endpoint but not the player still sees the slides.
[RegisterPerRequest]
public class DeckPreviews(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IPublicUrls urls,
    IRenderTokens tokens,
    IServerDraws draws,
    IStoredSlideChecks stored,
    PreviewInstructions instructions,
    IDeckTranslations translations)
{
    // What both sides of preview_deck start from: the deck the caller may edit, the slides asked for, the language, and the
    // stored findings.
    public async Task<DeckToPreview> FindAsync(string deckId, IReadOnlyList<int>? slides, string? language)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        var deck = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => new { d.Id, d.Slug }).SingleAsync();
        var count = await db.Slides.AsNoTracking().CountAsync(s => s.DeckId == deckId && s.DeletedAt == null);
        var numbers = slides is { Count: > 0 } ? slides.Distinct().ToList() : Enumerable.Range(1, count).ToList();
        if (numbers.Any(n => n < 1 || n > count))
        {
            throw new BadRequestException($"slides: no slide {numbers.First(n => n < 1 || n > count)}");
        }

        var settings = await translations.ForDeckAsync(deckId);
        var asked = RequestedLanguage.For(settings, language);
        var named = asked is null ? null : LanguageCatalogue.Find(asked)?.EnglishName ?? asked;
        // While translations are on, every finding names the language it was found in, the primary included.
        var stamp = settings.Enabled ? settings.Primary : null;
        var found = await stored.CheckAsync(deck.Id, numbers, CancellationToken.None);
        return new DeckToPreview(
            deck.Id,
            numbers,
            asked,
            named,
            asked ?? stamp,
            LanguagePaths.Player(urls.Base, deck.Id, deck.Slug, asked),
            $"{urls.Base}/api/cards/{Uri.EscapeDataString(deck.Id)}.png",
            [.. found.Select(f => f with { Language = stamp })]);
    }

    public async Task<PreviewDeckOutcome> PreviewAsync(string deckId, IReadOnlyList<int>? slides, string? language = null)
    {
        var deck = await FindAsync(deckId, slides, language);
        var numbers = deck.Numbers;
        var token = tokens.Issue(deck.DeckId, RenderPurpose.Preview);
        var renderUrl = $"{LanguagePaths.Render(urls.Base, deck.DeckId, "{slide}", deck.Language)}#token={token}";
        var lifetime = RenderTokens.LifetimeOf(RenderPurpose.Preview);
        var images = new List<byte[]>(numbers.Count);
        var findings = new List<SlideFinding>(deck.StoredFindings);
        foreach (var number in numbers)
        {
            try
            {
                var rendered = await draws.RenderSlideAsync(deck.DeckId, number, deck.Language, DrawLimits.CALL, CancellationToken.None);
                images.Add(rendered.Png);
                findings.AddRange(rendered.Findings.Select(f => f with { Language = deck.MeasuredLanguage }));
            }
            catch (Exception error) when (error is RendererUnavailableException or TimeoutException or RenderingFailedException)
            {
                break;
            }
        }

        return new PreviewDeckOutcome(
            new PreviewDeckResult(
                renderUrl,
                numbers,
                new PreviewViewport(PreviewInstructions.WIDTH, PreviewInstructions.HEIGHT),
                PreviewInstructions.WAIT_FOR,
                (int)lifetime.TotalSeconds,
                deck.PlayerUrl,
                deck.ShareCardUrl,
                instructions.Fill(renderUrl, numbers, images.Count, deck.PlayerUrl, lifetime, deck.LanguageName),
                images.Count,
                SlideFinding.Sorted(findings)),
            images);
    }
}
