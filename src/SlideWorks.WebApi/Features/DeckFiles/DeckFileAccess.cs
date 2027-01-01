using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// Who may use a deck's files (SW-569 C3): a person who can edit the deck. A deck the caller can't view is 404, one they
// can view but not edit is 403. It reads access fresh, so it also serves as the check at the write.
[RegisterPerRequest]
public class DeckFileAccess(IDeckAccess access)
{
    public async Task RequireEditorAsync(string deckId, ICurrentActor actor)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }

        if (!await access.CanEditAsync(deckId, actor))
        {
            throw DeckFileRefusals.NotEditor();
        }
    }
}
