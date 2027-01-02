using Agoda.IoC.Core;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// An ended talk's results as a file named by the deck and the day the talk started, and the mark that they were read
// (SW-12 K6, K7). A running talk is refused before anything is written or marked. It checks no access. Per request.
[RegisterPerRequest]
public class ResultsCsvDownload(ITalkResults results, ITalkReads reads, IDisplayDates dates, AppDbContext db)
{
    public const string RUNNING = "The talk is still running. Download its answers after it ends.";
    private const string CONTENT_TYPE = "text/csv; charset=utf-8";
    private const int DAY = 10;

    public async Task<IActionResult> DownloadAsync(string deckId, Guid talk, CancellationToken ct)
    {
        var read = await results.ReadAsync(deckId, talk, int.MaxValue, ct);
        if (read.EndedAt == null)
        {
            throw new ConflictException(RUNNING);
        }
        var slug = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.Slug).SingleAsync(ct);
        var file = new FileContentResult(ResultsCsv.Write(read), CONTENT_TYPE)
        {
            FileDownloadName = $"{slug}-{dates.Format(read.StartedAt)[..DAY]}.csv",
        };
        await reads.MarkAsync(talk, ct);
        return file;
    }
}
