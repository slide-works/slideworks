using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Presenting.Views;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// A deck's files for the presenter window and the remote (SW-569 C9): the deck page's files, in its order and with its
// slide numbers, each saying whether it was handed out in the open session. The caller has checked access.
[RegisterPerRequest]
public class PresenterFiles(AppDbContext db, IDeckFileViews views)
{
    public async Task<IReadOnlyList<PresenterFile>> ForDeckAsync(string deckId, CancellationToken cancellationToken)
    {
        var files = (await views.ForDeckAsync(deckId)).Items;
        if (files.Count == 0)
        {
            return [];
        }

        var fileIds = files.Select(f => f.Id).ToList();
        var handedOut = await db.DeckFileHandouts.AsNoTracking()
            .Where(h => fileIds.Contains(h.FileId)
                && db.AudienceSessions.Any(s => s.Id == h.SessionId && s.DeckId == deckId && s.EndedAt == null))
            .Select(h => h.FileId)
            .ToListAsync(cancellationToken);
        return files
            .Select(f => new PresenterFile(
                f.Id, f.Name, f.Size, f.Audience, f.Note, [.. f.Slides.Select(s => s.Number)], handedOut.Contains(f.Id)))
            .ToList();
    }
}
