using Microsoft.EntityFrameworkCore.Storage;

namespace SlideWorks.WebApi.Features.Images.Drafts.Adopt;

// The pictures one write has adopted, and what happens to their copies if it fails (C9). The write commits through
// CommitAsync, and calls FailedAsync inside its transaction block, so before the rollback: a copy's key is the deck's and
// the draft's id, so once the deck's lock is released another call may adopt the same draft into the same file.
public sealed class AdoptedPictures(IDraftPictures drafts, string deckId, ILogger logger)
{
    private readonly List<string> ids = [];
    private bool committing;

    public void Add(IReadOnlyList<string> adopted) => ids.AddRange(adopted);

    public Task CommitAsync(IDbContextTransaction transaction)
    {
        committing = true;
        return transaction.CommitAsync();
    }

    // Once the commit has been asked for, a failure may have come after the database committed, so the copies stay.
    public async Task FailedAsync()
    {
        if (ids.Count == 0)
        {
            return;
        }
        if (committing)
        {
            logger.LogError("A write to deck {DeckId} failed after its commit began; the files of images {ImageIds} are kept", deckId, ids);
            return;
        }
        await drafts.DiscardAsync(deckId, ids);
    }
}
