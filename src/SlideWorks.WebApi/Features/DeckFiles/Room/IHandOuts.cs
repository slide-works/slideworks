using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// Handing a deck's files to the room, for the people who present it (SW-569 C8, C9).
public interface IHandOuts
{
    // Checks, in this order: access (a deck the actor can't view is 404, one they can't present 403), file_not_found,
    // not_for_audience, then a file with no live slide (nothing to write), then not_live. Refusals are
    // DeckFileRefusedException.
    Task HandOutAsync(string deckId, string fileId, ICurrentActor actor, CancellationToken cancellationToken);

    // The deck's files for the presenter view, in the deck page's order. The caller has checked access.
    Task<IReadOnlyList<PresenterFile>> ForPresenterAsync(string deckId, CancellationToken cancellationToken);
}
