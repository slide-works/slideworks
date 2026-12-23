using System.Globalization;
using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SlideWorks.Core;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.LiveSpeech.TranslationLog;

// The admin's translation log over CaptionLines and CaptionDeliveries (SW-1462 C1, C4). A talk is a Live run; it is in the
// log while it has a logged line that has not been cleared, and only those lines are read. An admin reads every talk on the
// server, whoever owns the deck. Caption text is never logged here.
[RegisterPerRequest(For = typeof(ITranslationLogReader))]
public class TranslationLogReader(AppDbContext db, ITranslationLogSwitch logSwitch, IOptions<JsonOptions> json) : ITranslationLogReader
{
    // D14: the newest talks only, with no paging in v1.
    private const int TALKS_SHOWN = 100;

    private const string CSV = "csv";
    private const string JSON = "json";

    public async Task<TranslationLogListView> ListAsync(CancellationToken ct)
    {
        var on = await logSwitch.IsOnAsync(ct);
        var talks = await InLog()
            .GroupBy(l => new { l.RunId, l.DeckId })
            .Select(g => new { g.Key.RunId, g.Key.DeckId, Started = g.Min(l => l.ReceivedAt), Lines = g.Count() })
            .OrderByDescending(t => t.Started).ThenBy(t => t.RunId)
            .Take(TALKS_SHOWN)
            .ToListAsync(ct);
        var runIds = talks.Select(t => t.RunId).ToList();
        var deckIds = talks.Select(t => t.DeckId).Distinct().ToList();
        var titles = await db.Decks.AsNoTracking().Where(d => deckIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, d => d.Title, ct);
        var heard = await InLog().Where(l => runIds.Contains(l.RunId)).Select(l => new { l.RunId, l.Lang }).Distinct().ToListAsync(ct);
        var sent = await (
            from delivery in db.CaptionDeliveries.AsNoTracking()
            join line in InLog() on delivery.LineId equals line.Id
            where runIds.Contains(line.RunId)
            select new { line.RunId, delivery.Lang })
            .Distinct().ToListAsync(ct);
        var heardByRun = heard.ToLookup(h => h.RunId, h => h.Lang);
        var sentByRun = sent.ToLookup(s => s.RunId, s => s.Lang);
        var rows = talks.Where(t => titles.ContainsKey(t.DeckId)).Select(t => new TranslationLogTalkRow(
                RunIdOf(t.RunId),
                t.DeckId,
                titles[t.DeckId],
                DisplayDate.Format(t.Started),
                Ordinal(heardByRun[t.RunId]).Concat(Ordinal(sentByRun[t.RunId])).Distinct(StringComparer.Ordinal).ToList(),
                t.Lines))
            .ToList();
        return new TranslationLogListView(on, rows);
    }

    public async Task<TranslationLogTalkView> TalkAsync(Guid runId, CancellationToken ct) => (await LoadTalkAsync(runId, ct)).View;

    public async Task<TranslationLogFile> ExportAsync(Guid runId, string? format, CancellationToken ct)
    {
        if (format is not (CSV or JSON))
        {
            throw new RefusalException(StatusCodes.Status400BadRequest, TranslationLogErrors.FORMAT_UNKNOWN, TranslationLogErrors.FORMAT_UNKNOWN_MESSAGE);
        }
        var (talk, started) = await LoadTalkAsync(runId, ct);
        var name = $"translation-log-{started.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}-{talk.RunId[..8]}.{format}";
        return format == CSV
            ? new TranslationLogFile(TranslationLogCsv.Write(talk), "text/csv; charset=utf-8", name)
            : new TranslationLogFile(JsonSerializer.SerializeToUtf8Bytes(talk, json.Value.JsonSerializerOptions), "application/json; charset=utf-8", name);
    }

    private IQueryable<Data.CaptionLineRow> InLog() => db.CaptionLines.AsNoTracking()
        .Where(l => l.Logged && l.LogClearedAt == null && db.Decks.Any(d => d.Id == l.DeckId));

    private async Task<(TranslationLogTalkView View, DateTimeOffset Started)> LoadTalkAsync(Guid runId, CancellationToken ct)
    {
        var lines = await InLog().Where(l => l.RunId == runId).OrderBy(l => l.Seq).ToListAsync(ct);
        if (lines.Count == 0)
        {
            throw new NotFoundException(TranslationLogErrors.NO_LOG);
        }
        var deliveries = await (
            from delivery in db.CaptionDeliveries.AsNoTracking()
            join line in InLog() on delivery.LineId equals line.Id
            where line.RunId == runId
            select delivery)
            .ToListAsync(ct);
        var deckId = lines[0].DeckId;
        var title = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.Title).SingleOrDefaultAsync(ct)
            ?? throw new NotFoundException(TranslationLogErrors.NO_LOG);
        var started = lines.Min(l => l.ReceivedAt);
        var languages = Ordinal(deliveries.Select(d => d.Lang).Distinct(StringComparer.Ordinal));
        var byLine = deliveries.ToLookup(d => d.LineId);
        var view = new TranslationLogTalkView(
            RunIdOf(runId),
            deckId,
            title,
            DisplayDate.Format(started),
            languages,
            lines.Select(l => new TranslationLogLine(
                    l.Seq,
                    At(l.ReceivedAt - started),
                    l.Slide,
                    l.Lang,
                    l.Text,
                    l.CleanedText,
                    l.RevisedText,
                    l.CleanupOutcome,
                    byLine[l.Id]
                        .OrderBy(d => d.Lang, StringComparer.Ordinal)
                        .Select(d => new TranslationLogDelivery(d.Lang, d.Text, d.Outcome, d.TranslateModelId, d.TranslateMs, d.SendMs))
                        .ToList()))
                .ToList());
        return (view, started);
    }

    private static string RunIdOf(Guid runId) => runId.ToString("D");

    private static List<string> Ordinal(IEnumerable<string> languages) => languages.Order(StringComparer.Ordinal).ToList();

    // The time since the talk's first logged line: mm:ss, or h:mm:ss from one hour.
    private static string At(TimeSpan since)
        => since >= TimeSpan.FromHours(1)
            ? string.Create(CultureInfo.InvariantCulture, $"{(int)since.TotalHours}:{since.Minutes:00}:{since.Seconds:00}")
            : string.Create(CultureInfo.InvariantCulture, $"{since.Minutes:00}:{since.Seconds:00}");
}
