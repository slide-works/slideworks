using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Look;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles.Room;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Look;
using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Presenting;

// The presenter's reads (SW-4): the presenter view, the presenter window's and the phone's one request (P3), and the
// signed-in person's live presentations (P4). The presenter view carries notes, so only the deck's owner or a person with write, signed in as a
// person, gets it (IDeckAccess.CanPresentAsync, P9: the owner, or a person with write while the deck is named or link, C5); anyone else gets 404 "Deck not found", as for an unknown deck.
[RegisterPerRequest]
public class PresenterQueries(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IPublicUrls urls,
    JoinViews joinViews,
    IDeckLooks looks,
    ITemplates templates,
    IDeckTranslations translations,
    IPresentations presentations,
    IHandOuts handOuts)
{
    public async Task<PresenterView> PresenterAsync(string deckId)
    {
        if (!await access.CanPresentAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        var deck = await db.Decks.AsNoTracking().SingleAsync(d => d.Id == deckId);
        var slides = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null)
            .OrderBy(s => s.Position)
            .ToListAsync();
        var template = await templates.ForDeckAsync(deck, CancellationToken.None);
        return PresenterView.From(deck, slides, template, looks.Of(deck, template), await joinViews.ForAsync(deck), urls,
            ScreenCaptionsView.From(ChromeOverridesView.From(deck.ChromeJson), await translations.ForDeckAsync(deck.Id)),
            await handOuts.ForPresenterAsync(deck.Id, CancellationToken.None));
    }

    public Task<LivePresentationsView> LiveAsync()
        => presentations.ListLiveAsync(deckIds => access.PresentableAsync(deckIds, actor));
}
