using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// The deck's corrections list for GET and PUT /api/decks/{id}/corrections. Owner only: anyone else, like an unknown deck,
// gets "Deck not found", the way the deck's talk length refuses.
// TODO: read the list and the suggestions from the deck and replace it for real, with validation, the activity line and
// the cache clear; for now GET answers the contract sample's data and PUT echoes the body.
[RegisterPerRequest]
public class DeckCorrectionsCommands(ICurrentActor actor, IDeckAccess access)
{
    public const int MAX = 100;

    public async Task<DeckCorrectionsView> GetAsync(string deckId)
    {
        await CheckOwnerAsync(deckId);
        return new DeckCorrectionsView(
            [new DeckCorrectionInput("cube control", "kubectl"), new DeckCorrectionInput("post gress", "Postgres")],
            ["useState", "docker-compose.yml", "api/v2"],
            MAX);
    }

    public async Task<DeckCorrectionsView> PutAsync(string deckId, PutDeckCorrectionsRequest request)
    {
        await CheckOwnerAsync(deckId);
        return new DeckCorrectionsView(request.Corrections, [], MAX);
    }

    private async Task CheckOwnerAsync(string deckId)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }
}
