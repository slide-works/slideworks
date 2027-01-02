using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// Who in the room gets a file (SW-569 C7). The rule is here and nowhere else: the audience has a file when it is for the
// audience, it is live, and it either goes with no live slide or was handed out in this session. It only reads, and needs
// no caller: the audience relay runs it with no request.
[RegisterPerRequest]
public class RoomFiles(AppDbContext db)
{
    // The session's files, by first slide number, files with no slide last, then by name.
    public async Task<IReadOnlyList<RoomFile>> ForSessionAsync(string deckId, Guid sessionId)
    {
        var offered = await LiveAudienceFiles(deckId)
            .Join(
                db.DeckFileVersions,
                f => new { FileId = f.Id, Number = f.CurrentVersion },
                v => new { v.FileId, v.Number },
                (f, v) => new { f.Id, f.Name, VersionId = v.Id, v.Bytes })
            .ToListAsync();
        if (offered.Count == 0)
        {
            return [];
        }

        var fileIds = offered.Select(f => f.Id).ToList();
        var links = await db.DeckFileSlides.AsNoTracking()
            .Where(l => fileIds.Contains(l.FileId))
            .Join(
                db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null),
                l => l.SlideId,
                s => s.Id,
                (l, s) => new { l.FileId, s.Id, s.Position })
            .ToListAsync();
        var handedOut = await db.DeckFileHandouts.AsNoTracking()
            .Where(h => h.SessionId == sessionId && fileIds.Contains(h.FileId))
            .Select(h => h.FileId)
            .ToListAsync();
        var slides = links.OrderBy(l => l.Position).ToLookup(l => l.FileId);
        return offered
            .Where(f => !slides.Contains(f.Id) || handedOut.Contains(f.Id))
            .OrderBy(f => slides[f.Id].Select(l => l.Position).DefaultIfEmpty(int.MaxValue).First())
            .ThenBy(f => f.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(f => f.Id, StringComparer.Ordinal)
            .Select(f => new RoomFile(
                f.Id,
                f.Name,
                DeckFileNames.KindOf(f.Name),
                DeckFileNames.SizeLabel(f.Bytes),
                f.VersionId,
                [.. slides[f.Id].Select(l => l.Id)]))
            .ToList();
    }

    // Whether the deck has any live file for the audience, handed out or not.
    public Task<bool> OfferedAsync(string deckId) => LiveAudienceFiles(deckId).AnyAsync();

    private IQueryable<Data.DeckFile> LiveAudienceFiles(string deckId)
        => db.DeckFiles.AsNoTracking().Where(f => f.DeckId == deckId && f.RemovedAt == null && f.ToAudience);
}
