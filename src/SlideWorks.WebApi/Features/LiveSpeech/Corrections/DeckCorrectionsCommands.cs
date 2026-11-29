using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.LiveSpeech.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// The deck's corrections list for GET and PUT /api/decks/{id}/corrections. Owner only: anyone else, like an unknown deck,
// gets "Deck not found", the way the deck's talk length refuses. A PUT checks the whole list before it writes anything, then
// replaces the rows and writes one activity line in one transaction, then drops the live pipeline's cached list.
[RegisterPerRequest]
public class DeckCorrectionsCommands(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IActivityLog activity,
    TranslationMerge merge,
    DeckCorrectionsCache liveCache)
{
    public const int MAX = CorrectionLimits.MAX_PAIRS;
    public const string SUMMARY = "changed the subtitle corrections";

    public async Task<DeckCorrectionsView> GetAsync(string deckId)
    {
        await CheckOwnerAsync(deckId);
        return await ViewAsync(deckId);
    }

    public async Task<DeckCorrectionsView> PutAsync(string deckId, PutDeckCorrectionsRequest? request)
    {
        await CheckOwnerAsync(deckId);
        var pairs = Check(request);

        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await db.DeckCorrections.Where(c => c.DeckId == deckId).ExecuteDeleteAsync();
            db.DeckCorrections.AddRange(pairs.Select((p, i) => new DeckCorrectionRow { Id = Guid.NewGuid(), DeckId = deckId, Heard = p.Heard, Meant = p.Meant, Position = i }));
            await db.SaveChangesAsync();
            await activity.RecordAsync(deckId, ActivityEntry.By(actor, null, SUMMARY));
            await transaction.CommitAsync();
        }

        liveCache.Forget(deckId);
        return await ViewAsync(deckId);
    }

    // The list as it will be stored (both sides trimmed), or a refusal.
    private static List<DeckCorrectionInput> Check(PutDeckCorrectionsRequest? request)
    {
        if (request?.Corrections is not { } given)
        {
            throw Refuse("corrections_missing", "corrections: required; a list of { heard, meant }, empty to clear it");
        }
        if (given.Count > MAX)
        {
            throw Refuse("too_many_corrections", $"corrections: at most {MAX} pairs, got {given.Count}");
        }

        var pairs = new List<DeckCorrectionInput>(given.Count);
        var heardSeen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (pair, index) in given.Select((p, i) => (p, i)))
        {
            var heard = pair?.Heard?.Trim() ?? "";
            var meant = pair?.Meant?.Trim() ?? "";
            if (heard.Length == 0 || meant.Length == 0)
            {
                throw Refuse("correction_empty", $"corrections[{index}]: heard and meant must both have text");
            }
            if (TextSlot.Length(heard) > CorrectionLimits.MAX_SIDE || TextSlot.Length(meant) > CorrectionLimits.MAX_SIDE)
            {
                throw Refuse("correction_too_long", $"corrections[{index}]: heard and meant must each be at most {CorrectionLimits.MAX_SIDE} characters");
            }
            if (!heardSeen.Add(heard))
            {
                throw Refuse("duplicate_heard", $"heard: \"{heard}\" appears twice");
            }
            pairs.Add(new DeckCorrectionInput(heard, meant));
        }
        return pairs;
    }

    private async Task<DeckCorrectionsView> ViewAsync(string deckId)
    {
        var rows = await db.DeckCorrections.AsNoTracking().Where(c => c.DeckId == deckId).OrderBy(c => c.Position).ToListAsync();
        var corrections = rows.Select(r => new DeckCorrectionInput(r.Heard, r.Meant)).ToList();
        var snapshot = await merge.LoadAsync(deckId);
        var suggestions = SlideTermSuggestions.From(snapshot, corrections.Select(c => c.Meant).ToHashSet(StringComparer.Ordinal));
        return new DeckCorrectionsView(corrections, suggestions, MAX);
    }

    private static RefusalException Refuse(string code, string message) => new(StatusCodes.Status400BadRequest, code, message);

    private async Task CheckOwnerAsync(string deckId)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }
}
