using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses.Data;

namespace SlideWorks.WebApi.Features.QuickPolls;

// One opened round of a quick word cloud or short text, with every entry stored in it, hidden ones too.
public sealed record QuickOpenedRound(OpenRound Round, IReadOnlyList<OpenEntry> Entries);

// The rounds of quick word clouds and short texts (SW-619 C11), for keeping them: the deck page's card, Save and
// get_poll_results. Every read is untracked. Per request.
[RegisterPerRequest]
public class QuickPollOpenRounds(AppDbContext db)
{
    // Each quick poll's opened rounds by number. A poll of another preset has none. Two queries, however many polls.
    public async Task<ILookup<Guid, QuickOpenedRound>> ReadAsync(IReadOnlyCollection<Guid> quickPollIds)
    {
        var rounds = await (
            from response in db.OpenResponses
            join round in db.OpenRounds on response.Id equals round.OpenResponseId
            where response.QuickPollId != null && quickPollIds.Contains(response.QuickPollId.Value) && round.OpenedAt != null
            select new { QuickPollId = response.QuickPollId!.Value, Round = round }).AsNoTracking().ToListAsync();
        var roundIds = rounds.Select(r => r.Round.Id).ToList();
        var entries = (await db.OpenEntries.AsNoTracking().Where(e => roundIds.Contains(e.RoundId)).ToListAsync())
            .ToLookup(e => e.RoundId);
        return rounds
            .OrderBy(r => r.Round.Number)
            .ToLookup(r => r.QuickPollId, r => new QuickOpenedRound(r.Round, [.. entries[r.Round.Id]]));
    }

    // True while the quick poll has a round that is open.
    public Task<bool> IsOpenAsync(Guid quickPollId) => (
        from response in db.OpenResponses
        join round in db.OpenRounds on response.Id equals round.OpenResponseId
        where response.QuickPollId == quickPollId && round.OpenedAt != null && round.ClosedAt == null
        select round.Id).AnyAsync();

    // The question of any quick poll's slots, "" when none was typed.
    public static string QuestionOf(string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        return slots.RootElement.GetProperty("question").GetString() ?? "";
    }
}
