using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;

namespace SlideWorks.WebApi.Features.DeckFiles;

// IDeckFileViews over the database: two reads, however many files the deck has. Removed files and deleted slides never show.
[RegisterPerRequest]
public class DeckFileViews(AppDbContext db) : IDeckFileViews
{
    public async Task<DeckFilesView> ForDeckAsync(string deckId)
    {
        var files = await db.DeckFiles.AsNoTracking()
            .Where(f => f.DeckId == deckId && f.RemovedAt == null)
            .Join(
                db.DeckFileVersions,
                f => new { FileId = f.Id, Number = f.CurrentVersion },
                v => new { v.FileId, v.Number },
                (f, v) => new { File = f, v.Bytes })
            .ToListAsync();
        var links = await db.DeckFileSlides.AsNoTracking()
            .Join(
                db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null),
                l => l.SlideId,
                s => s.Id,
                (l, s) => new { l.FileId, s.Id, s.Position })
            .ToListAsync();
        var slides = links.OrderBy(l => l.Position).ToLookup(l => l.FileId, l => new DeckFileSlideView(l.Id, l.Position + 1));
        var items = files
            .Select(f => new DeckFileView(
                f.File.Id,
                f.File.Name,
                DeckFileNames.KindOf(f.File.Name),
                DeckFileNames.SizeLabel(f.Bytes),
                f.File.ToAudience,
                f.File.Note,
                [.. slides[f.File.Id]],
                f.File.CurrentVersion))
            .OrderBy(f => f.Slides.Count == 0 ? int.MaxValue : f.Slides[0].Number)
            .ThenBy(f => f.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(f => f.Id, StringComparer.Ordinal)
            .ToList();
        return new DeckFilesView(items, DeckFileLimits.FILES_MAX, DeckFileLimits.BYTES_MAX);
    }

    public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<DeckSlideFile>>> BySlideAsync(string deckId)
        => (await ForDeckAsync(deckId)).Items
            .SelectMany(file => file.Slides, (file, slide) => (slide.Id, File: new DeckSlideFile(file.Id, file.Name)))
            .GroupBy(pair => pair.Id, pair => pair.File)
            .ToDictionary(group => group.Key, group => (IReadOnlyList<DeckSlideFile>)[.. group]);
}
