using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls.Data;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The quick poll reads and the close that every quick poll service shares (SW-619 C1). Each runs on the request's context,
// so a call inside a caller's transaction is part of it, and the rows come back tracked. Per request.
[RegisterPerRequest]
public class QuickPollRows(AppDbContext db, RoundClosing closing, QuickOpenPolls openPolls)
{
    // The session's quick poll that is not dismissed, or null.
    public Task<QuickPoll?> CurrentAsync(Guid sessionId)
        => db.QuickPolls.SingleOrDefaultAsync(q => q.SessionId == sessionId && q.DismissedAt == null);

    // The deck's quick poll with this id, or null when the id is not this deck's.
    public Task<QuickPoll?> FindAsync(string deckId, Guid id)
        => db.QuickPolls.SingleOrDefaultAsync(q => q.DeckId == deckId && q.Id == id);

    // The quick poll's poll rounds by number: none for a word cloud or short text.
    public async Task<IReadOnlyList<PollRound>> RoundsAsync(Guid quickPollId)
        => await RoundsOf(quickPollId).OrderBy(r => r.Number).ToListAsync();

    // Whether a round is open, a poll's or a word cloud's or short text's.
    public async Task<bool> IsOpenAsync(QuickPoll quick)
        => QuickOpenPolls.Asks(quick.Preset)
            ? await openPolls.IsOpenAsync(quick.Id)
            : await RoundsOf(quick.Id).AnyAsync(r => r.OpenedAt != null && r.ClosedAt == null);

    // How many guests answered in the last round, which must be closed.
    public async Task<int> AnsweredAsync(QuickPoll quick)
        => QuickOpenPolls.Asks(quick.Preset)
            ? await openPolls.AnsweredAsync(quick.Id)
            : (await RoundsAsync(quick.Id))[^1].Final!.Answered;

    // Closes the open round, inside the caller's transaction, which holds the poll lock. False when none was open.
    public async Task<bool> CloseOpenRoundAsync(QuickPoll quick)
    {
        if (QuickOpenPolls.Asks(quick.Preset))
        {
            return await openPolls.CloseAsync(quick);
        }
        if (await RoundsOf(quick.Id).SingleOrDefaultAsync(r => r.OpenedAt != null && r.ClosedAt == null) is not { } round)
        {
            return false;
        }
        await closing.CloseAsync(round, quick.Layout, quick.SlotsJson);
        return true;
    }

    // Stores who was there on the last round, which this close closed. The caller saves.
    public async Task SetJoinedAtCloseAsync(QuickPoll quick, int joined)
    {
        if (QuickOpenPolls.Asks(quick.Preset))
        {
            await openPolls.SetJoinedAtCloseAsync(quick.Id, joined);
            return;
        }
        (await RoundsAsync(quick.Id))[^1].JoinedAtClose = joined;
    }

    // Kept (C1, C11): at least one of its closed rounds has an answer. A word cloud or short text has open-response rounds,
    // not poll rounds, and one stored entry counts, hidden or not.
    public async Task<bool> IsKeptAsync(QuickPoll quick)
    {
        if (QuickOpenPolls.Asks(quick.Preset))
        {
            return await HasClosedEntryAsync(quick.Id);
        }
        var finals = await RoundsOf(quick.Id).Where(r => r.OpenedAt != null && r.ClosedAt != null).Select(r => r.Final).ToListAsync();
        return finals.Any(final => final is { Answered: > 0 });
    }

    private Task<bool> HasClosedEntryAsync(Guid quickPollId) => (
        from response in db.OpenResponses
        join round in db.OpenRounds on response.Id equals round.OpenResponseId
        join entry in db.OpenEntries on round.Id equals entry.RoundId
        where response.QuickPollId == quickPollId && round.OpenedAt != null && round.ClosedAt != null
        select entry.Id).AnyAsync();

    private IQueryable<PollRound> RoundsOf(Guid quickPollId)
        => db.PollRounds.Where(r => r.Kind == PollKind.Quick && db.QuickPolls.Any(q => q.Id == quickPollId && q.PollId == r.PollId));
}
