using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Translations.Mcp;
using SlideWorks.WebApi.Features.Translations.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Translations;

// The deck page's Translations card (SW-886 K7): reads and changes a deck's translation settings for a person who can
// edit the deck, the same check as set_translations. Anyone else gets 404 "Deck not found".
[RegisterPerRequest]
public class TranslationsCard(IDeckAccess access, ICurrentActor actor, TranslationMerge merge, TranslationSettingsCommands commands, AppDbContext db, IPublicUrls urls)
{
    public async Task<TranslationsView> GetAsync(string deckId)
    {
        await RequireEditorAsync(deckId);
        return await ViewAsync(deckId);
    }

    public async Task<TranslationsView> ChangeAsync(string deckId, SetTranslationsChange change)
    {
        await RequireEditorAsync(deckId);
        await commands.ChangeAsync(deckId, change);
        return await ViewAsync(deckId);
    }

    private async Task<TranslationsView> ViewAsync(string deckId)
    {
        var snapshot = await merge.LoadAsync(deckId);
        // Counted as if translations were on, so the numbers are the same while they are off.
        var counted = snapshot with { Settings = snapshot.Settings with { Enabled = true } };
        var slug = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.Slug).SingleAsync();
        var player = urls.Deck(deckId, slug);
        var languages = new List<TranslationLanguageView>(snapshot.Settings.Languages.Count);
        foreach (var code in snapshot.Settings.Languages)
        {
            var language = LanguageCatalogue.Find(code) ?? throw new InvalidOperationException($"Deck {deckId} offers {code}, which is not in the language catalogue.");
            var slides = TranslationMerge.Merge(counted, code).Slides;
            var coverage = TranslationCoverage.Of(slides);
            languages.Add(new TranslationLanguageView(
                code, language.Name, language.EnglishName, coverage.Lines, coverage.Current, coverage.Stale, coverage.Missing,
                TranslationCoverage.SlidesWith(slides, LineState.Missing), TranslationCoverage.SlidesWith(slides, LineState.Stale),
                $"{player}?language={code}"));
        }

        return new TranslationsView(snapshot.Settings.Enabled, snapshot.Settings.Primary, languages);
    }

    private async Task RequireEditorAsync(string deckId)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }
}
