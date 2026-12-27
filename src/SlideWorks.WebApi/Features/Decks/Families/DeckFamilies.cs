using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Decks.Families;

// TODO(B1): a stub. It answers in the contract's shape and writes nothing; the real one moves the deck under C1's locks,
// with C5's refusals.
[RegisterPerRequest(For = typeof(IDeckFamilies))]
public class DeckFamilies(ICurrentActor actor, IDeckAccess access) : IDeckFamilies
{
    public async Task<DeckMoveResult> MoveAsync(string deckId, DeckMoveRequest request)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        return new DeckMoveResult(request.ParentId, request.FromParentId, PreviousFolderId: null, NewAccess: null);
    }
}
