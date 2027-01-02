using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// Handing a file to the room (SW-569 C8). A press while the session is ending needs no lock against End: a press that
// still found the session open counts for it, and the file is in that session's after-talk list.
[RegisterPerRequest]
public class HandOuts(AppDbContext db, IDeckAccess access, DeckFileWrites writes, PresenterFiles presenterFiles, TimeProvider clock)
    : IHandOuts
{
    public const string FORBIDDEN = "Only a person who can present the deck can hand out its files";

    public async Task HandOutAsync(string deckId, string fileId, ICurrentActor actor, CancellationToken cancellationToken)
    {
        await RequirePresenterAsync(deckId, actor);
        var wrote = false;
        await writes.RunAsync(
            deckId,
            DeckFileActor.From(actor),
            tool: null,
            async token =>
            {
                // Asked again under the lock: the right to present may have been taken away while this press waited.
                await RequirePresenterAsync(deckId, actor);
                var summary = await InsertAsync(deckId, fileId, actor, token);
                wrote = summary is not null;
                return summary;
            },
            cancellationToken);
        if (!wrote)
        {
            // A repeated press. If telling the phones failed the first time, this is what gets the file to them.
            await writes.AnnounceAsync(deckId);
        }
    }

    public Task<IReadOnlyList<PresenterFile>> ForPresenterAsync(string deckId, CancellationToken cancellationToken)
        => presenterFiles.ForDeckAsync(deckId, cancellationToken);

    private async Task RequirePresenterAsync(string deckId, ICurrentActor actor)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }

        if (!await access.CanPresentAsync(deckId, actor))
        {
            throw new ForbiddenException(FORBIDDEN);
        }
    }

    // Under the deck's lock. The activity sentence when the press wrote the handout, and null when there is nothing to
    // write: the file goes with no slide, so the audience has it already, or it was handed out before.
    private async Task<string?> InsertAsync(string deckId, string fileId, ICurrentActor actor, CancellationToken cancellationToken)
    {
        var file = await db.DeckFiles.AsNoTracking()
            .Where(f => f.Id == fileId && f.DeckId == deckId && f.RemovedAt == null)
            .Select(f => new { f.Name, f.ToAudience })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw DeckFileRefusals.FileNotFound();
        if (!file.ToAudience)
        {
            throw DeckFileRefusals.NotForAudience();
        }

        var goesWithASlide = await db.DeckFileSlides.AnyAsync(
            l => l.FileId == fileId && db.Slides.Any(s => s.Id == l.SlideId && s.DeckId == deckId && s.DeletedAt == null),
            cancellationToken);
        if (!goesWithASlide)
        {
            return null;
        }

        var sessionId = await db.AudienceSessions.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.EndedAt == null)
            .Select(s => (Guid?)s.Id)
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw DeckFileRefusals.NotLive();
        // The deck's lock serialises every press, so a row that isn't there now can't appear before this one is saved, which
        // the activity log does with its entry.
        if (await db.DeckFileHandouts.AnyAsync(h => h.SessionId == sessionId && h.FileId == fileId, cancellationToken))
        {
            return null;
        }

        db.DeckFileHandouts.Add(new DeckFileHandout
        {
            SessionId = sessionId,
            FileId = fileId,
            At = clock.GetUtcNow(),
            UserId = actor.PresenterId!.Value,
        });
        return $"handed out {file.Name}";
    }
}
