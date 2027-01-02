using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// Every slide of a deck as the results need it (K4), in one query. A deleted slide has no number.
[RegisterPerRequest]
public class ResultSlides(AppDbContext db)
{
    private const string QUESTION = "question";

    public async Task<IReadOnlyList<ResultSlide>> ReadAsync(string deckId, CancellationToken ct = default)
    {
        var slides = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId)
            .OrderBy(s => s.Position)
            .ThenBy(s => s.Id)
            .Select(s => new { s.Id, s.Position, s.Layout, s.SlotsJson, Deleted = s.DeletedAt != null })
            .ToListAsync(ct);
        return [.. slides.Select(s => new ResultSlide(s.Id, s.Deleted ? null : s.Position + 1, s.Layout, s.SlotsJson, QuestionOf(s.Layout, s.SlotsJson)))];
    }

    private static string QuestionOf(string layout, string slotsJson)
    {
        if (LayoutCatalogue.Find(layout)?.Slots.Fields.Any(f => f.Name == QUESTION) != true)
        {
            return "";
        }

        using var slots = JsonDocument.Parse(slotsJson);
        return slots.RootElement.GetProperty(QUESTION).GetString() ?? "";
    }
}
