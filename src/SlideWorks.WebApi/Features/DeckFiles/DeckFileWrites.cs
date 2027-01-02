using Agoda.IoC.Core;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.DeckFiles;

// The one way a deck's files are written (SW-569 C1): under the deck's lock, one activity entry in the same transaction,
// the audience refreshed and
// one DeckFilesChanged after the commit. Deck.Revision and UpdatedAt never move for a file.
[RegisterPerRequest]
public class DeckFileWrites(AppDbContext db, IActivityLog activity, IDeckEvents events, IAudienceRelay audience)
{
    public const string ACTIVITY_PREFIX = "files: ";

    // change runs inside the transaction: it checks what it relies on, changes entities on this request's AppDbContext
    // and gives the activity sentence, without the prefix, or null when there was nothing to change (nothing is then
    // written or sent). A context with unsaved changes is refused, and what it merely tracks is dropped first, so change
    // reads every row fresh: query what you change inside it.
    public async Task RunAsync(
        string deckId, DeckFileActor actor, string? tool, Func<CancellationToken, Task<string?>> change, CancellationToken cancellationToken)
    {
        if (db.ChangeTracker.HasChanges())
        {
            throw new InvalidOperationException("A deck file write needs a context with no unsaved changes: save them first.");
        }

        db.ChangeTracker.Clear();
        var committed = false;
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await db.LockDecksAsync([deckId], cancellationToken);
            if (await change(cancellationToken) is not { } summary)
            {
                return;
            }

            // Saves the change's entities together with the entry.
            await activity.RecordAsync(deckId, new ActivityEntry(actor.Name, actor.Kind, actor.Via, tool, ACTIVITY_PREFIX + summary, actor.UserId));
            // Not the request's token: a commit that is cancelled halfway has no known outcome.
            await transaction.CommitAsync(CancellationToken.None);
            committed = true;
        }
        finally
        {
            // What was not committed must not go out with this context's next save.
            if (!committed)
            {
                db.ChangeTracker.Clear();
            }
        }

        await AnnounceAsync(deckId);
    }

    // Tells the phones, then the screens, what the deck's files are now. RunAsync does it after each commit. A caller that
    // finds its write already made does it too, since the first telling may have failed.
    public async Task AnnounceAsync(string deckId)
    {
        // The phones first (C7): the room's files are part of its state, which no deck event makes it compose again.
        try
        {
            await audience.RefreshAsync(deckId);
        }
        finally
        {
            // The write is committed and a repeat of it changes nothing, so the event goes out also when the refresh failed.
            await events.PublishAsync(new DeckFilesChanged(deckId));
        }
    }
}
