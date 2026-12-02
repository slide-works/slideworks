using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Translations;

namespace SlideWorks.WebApi.Features.Live;

// The big screen's captions language for a deck, read from its chrome and its translation settings.
public interface IScreenCaptions
{
    Task<ScreenCaptionsView> ForDeckAsync(string deckId, CancellationToken cancellationToken);
}

// Per request, because it uses the database.
[RegisterPerRequest(For = typeof(IScreenCaptions))]
public class ScreenCaptions(AppDbContext db, IDeckTranslations translations) : IScreenCaptions
{
    public async Task<ScreenCaptionsView> ForDeckAsync(string deckId, CancellationToken cancellationToken)
    {
        var chrome = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.ChromeJson).SingleOrDefaultAsync(cancellationToken);
        return ScreenCaptionsView.From(ChromeOverridesView.From(chrome), await translations.ForDeckAsync(deckId));
    }
}
