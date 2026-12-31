using Agoda.IoC.Core;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.OpenResponses;

// Hide and restore an entry on the presenter's control view (D4, D11). The number is the entry's number on that view; one
// it doesn't list is 404 no_entry, and nothing is written. Hiding a word sets HiddenAt on every row of the round with its
// text key; hiding an answer sets it on that guest's row. A row already in the asked state keeps its HiddenAt, and when no
// row changes nothing is written and nothing is published.
[RegisterPerRequest]
public class OpenResponseModeration(AppDbContext db, OpenResponseControls controls, TimeProvider clock)
{
    public const string NO_ENTRY = "no_entry";

    public Task<OpenResponseControlView> HideAsync(string deckId, int slide, int number, string? round = null) => SetHiddenAsync(deckId, slide, number, hidden: true, round);

    public Task<OpenResponseControlView> RestoreAsync(string deckId, int slide, int number, string? round = null) => SetHiddenAsync(deckId, slide, number, hidden: false, round);

    // A round, when given, must be the current one, read under the round's lock (C11): a number means another entry in
    // another round.
    // One write transaction (EF begins SQLite's BEGIN IMMEDIATE) around the read, the check and the write, so two hides
    // can't lose a revision; the event goes out only after the commit.
    private async Task<OpenResponseControlView> SetHiddenAsync(string deckId, int slide, int number, bool hidden, string? round)
    {
        await controls.RequirePresenterAsync(deckId);
        OpenResponseControls.Located located;
        bool changed;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await db.LockAsync(OpenResponseControls.RoundLock(deckId));
            // Before the lookup, which finds nothing once a quick poll is gone and nothing has taken its place.
            if (await OpenRoundChecks.QuickRoundDismissedAsync(db, deckId, sessionId: null, round, CancellationToken.None) == true)
            {
                throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
            }
            located = await controls.LocateAsync(deckId, slide);
            if (round != null && (!Guid.TryParse(round, out var asked) || located.Current?.Id != asked))
            {
                throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
            }
            var entry = OpenResponseControls.EntriesOf(located.Kind, located.Rows).SingleOrDefault(found => found.Entry.Number == number);
            if (entry.Entry == null)
            {
                throw new NotFoundException(NO_ENTRY);
            }
            var changing = entry.Rows.Where(row => (row.HiddenAt != null) != hidden).ToList();
            changed = changing.Count > 0;
            if (changed)
            {
                var now = clock.GetUtcNow();
                changing.ForEach(row => row.HiddenAt = hidden ? now : null);
                located.Current!.Revision++;
                await db.SaveChangesAsync();
                await transaction.CommitAsync();
            }
        }
        return changed ? await controls.AnnounceAsync(located) : await controls.ViewOfAsync(located);
    }
}
