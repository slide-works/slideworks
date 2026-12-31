using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The rounds of a quick word cloud or short text (SW-619 C11), which are open-response rounds, not poll rounds. Its record
// and first round are made at start. Every write takes the deck's open-round lock, which guests' submits take alone, so
// with the poll lock already held an answer is either stored before a close or refused. Each runs inside the caller's
// transaction. Per request.
[RegisterPerRequest]
public class QuickOpenPolls(AppDbContext db, IAudienceRoster roster, TimeProvider clock)
{
    // Whether the preset asks for words or a short text: it has no poll and no poll rounds.
    public static bool Asks(QuickPreset preset) => preset is QuickPreset.Cloud or QuickPreset.Text;

    public static OpenResponseKind KindOf(QuickPreset preset) => preset switch
    {
        QuickPreset.Cloud => OpenResponseKind.WordCloud,
        QuickPreset.Text => OpenResponseKind.OpenText,
        _ => throw new ArgumentOutOfRangeException(nameof(preset), preset, "Only a word cloud or short text has an open response."),
    };

    // Taken after the poll lock, never before it.
    public Task LockAsync(string deckId) => db.LockAsync(OpenResponseControls.RoundLock(deckId), CancellationToken.None);

    // Adds the quick poll's record and its round 1, open. The caller holds the lock and saves.
    public void Add(QuickPoll quick)
    {
        var response = new OpenResponse { Id = Guid.NewGuid(), DeckId = quick.DeckId, QuickPollId = quick.Id, Kind = KindOf(quick.Preset) };
        db.OpenResponses.Add(response);
        db.OpenRounds.Add(RoundOf(quick, response.Id, number: 1));
    }

    // Opens the round after the last one, which must be closed.
    public async Task AddRoundAsync(QuickPoll quick)
    {
        var responseId = await ResponseIdAsync(quick.Id);
        var last = await db.OpenRounds.Where(r => r.OpenResponseId == responseId).MaxAsync(r => r.Number, CancellationToken.None);
        db.OpenRounds.Add(RoundOf(quick, responseId, last + 1));
        await db.SaveChangesAsync(CancellationToken.None);
    }

    public Task<Guid> ResponseIdAsync(Guid quickPollId)
        => db.OpenResponses.Where(r => r.QuickPollId == quickPollId).Select(r => r.Id).SingleAsync(CancellationToken.None);

    public Task<bool> IsOpenAsync(Guid quickPollId) => OpenRoundsOf(quickPollId).AnyAsync(CancellationToken.None);

    // Closes the open round, with the roster's count of who was there. False when none was open.
    public async Task<bool> CloseAsync(QuickPoll quick)
    {
        await LockAsync(quick.DeckId);
        if (await OpenRoundsOf(quick.Id).SingleOrDefaultAsync(CancellationToken.None) is not { } round)
        {
            return false;
        }
        round.ClosedAt = clock.GetUtcNow();
        round.JoinedAtClose = await roster.CountAsync(quick.SessionId.ToString());
        round.Revision++;
        await db.SaveChangesAsync(CancellationToken.None);
        return true;
    }

    // Stores who was there on the last round, in place of the count its close took. The caller saves.
    public async Task SetJoinedAtCloseAsync(Guid quickPollId, int joined)
    {
        var last = await (
            from round in db.OpenRounds
            join response in db.OpenResponses on round.OpenResponseId equals response.Id
            where response.QuickPollId == quickPollId
            orderby round.Number descending
            select round).FirstAsync(CancellationToken.None);
        last.JoinedAtClose = joined;
    }

    // How many guests sent something in the last round, hidden or not.
    public async Task<int> AnsweredAsync(Guid quickPollId)
    {
        var last = await (
            from round in db.OpenRounds
            join response in db.OpenResponses on round.OpenResponseId equals response.Id
            where response.QuickPollId == quickPollId
            orderby round.Number descending
            select round.Id).FirstAsync(CancellationToken.None);
        return await db.OpenEntries.Where(e => e.RoundId == last).Select(e => e.GuestId).Distinct().CountAsync(CancellationToken.None);
    }

    private IQueryable<OpenRound> OpenRoundsOf(Guid quickPollId)
        => db.OpenRounds.Where(r => r.ClosedAt == null && r.OpenedAt != null
            && db.OpenResponses.Any(o => o.Id == r.OpenResponseId && o.QuickPollId == quickPollId));

    private OpenRound RoundOf(QuickPoll quick, Guid responseId, int number) => new()
    {
        Id = Guid.NewGuid(),
        OpenResponseId = responseId,
        SessionId = quick.SessionId,
        Number = number,
        OpenedAt = clock.GetUtcNow(),
    };
}
