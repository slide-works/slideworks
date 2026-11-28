using Agoda.IoC.Core;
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
public class TranslationsCard(IDeckAccess access, ICurrentActor actor)
{
    public async Task<TranslationsView> GetAsync(string deckId)
    {
        await RequireEditorAsync(deckId);
        // TODO: build the view from the deck's settings and one TranslationMerge.LoadAsync snapshot, with coverage per language.
        return new TranslationsView(false, "en", []);
    }

    public async Task<TranslationsView> ChangeAsync(string deckId, SetTranslationsChange change)
    {
        await RequireEditorAsync(deckId);
        // TODO: change the settings through TranslationSettingsCommands.ChangeAsync, then answer the view as GetAsync does.
        throw new BadRequestException("not built yet");
    }

    private async Task RequireEditorAsync(string deckId)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }
}
