using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.LiveSpeech.Data;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Realtime.Captions;

// Stores a row per final line and per delivery (L8, L9). Each call uses its own scope. Text is kept only when the run keeps the
// transcript (D4). It never throws and never logs caption text: a failure logs ids only and is swallowed. A failed line returns
// Guid.Empty, and a delivery for that id is skipped.
[RegisterSingleton(For = typeof(ICaptionRecords))]
public sealed class CaptionRecords(IServiceScopeFactory scopes, ILogger<CaptionRecords> log) : ICaptionRecords
{
    public async Task<Guid> LineAsync(string deckId, CaptionSegment segment, CaptionsRoomState room, DateTimeOffset receivedAt, CancellationToken cancellationToken)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var row = new CaptionLineRow
            {
                Id = Guid.NewGuid(),
                DeckId = deckId,
                RunId = room.RunId,
                Seq = checked((int)segment.Seq),
                Lang = segment.Lang,
                Slide = segment.Slide,
                ReceivedAt = receivedAt,
                HeardAtMs = segment.HeardAtMs,
                SttMs = segment.SttMs,
                SttModelId = segment.SttModel,
                Confidence = segment.Confidence,
                Text = room.KeepTranscript ? segment.Text : null,
            };
            db.CaptionLines.Add(row);
            await db.SaveChangesAsync(cancellationToken);
            return row.Id;
        }
        catch (Exception e)
        {
            log.LogWarning(e, "Caption line not stored for deck {DeckId}, run {RunId}, seq {Seq}", deckId, room.RunId, segment.Seq);
            return Guid.Empty;
        }
    }

    public async Task DeliveryAsync(Guid lineId, string lang, TranslationOutcome outcome, string? translateModelId, int translateMs, int sendMs, CancellationToken cancellationToken)
    {
        if (lineId == Guid.Empty)
        {
            return;
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.CaptionDeliveries.Add(new CaptionDeliveryRow
            {
                Id = Guid.NewGuid(),
                LineId = lineId,
                Lang = lang,
                Outcome = outcome,
                TranslateModelId = translateModelId,
                TranslateMs = translateMs,
                SendMs = sendMs,
            });
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (Exception e)
        {
            log.LogWarning(e, "Caption delivery not stored for line {LineId}, lang {Lang}", lineId, lang);
        }
    }

    public async Task CleanupAsync(Guid lineId, CleanupResult result, CancellationToken cancellationToken)
    {
        if (lineId == Guid.Empty)
        {
            return;
        }

        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var row = await db.CaptionLines.SingleAsync(l => l.Id == lineId, cancellationToken);
            row.CleanupOutcome = result.Outcome;
            row.CleanupModelId = result.ModelId;
            row.CleanupMs = result.Ms;
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (Exception e)
        {
            log.LogWarning(e, "Caption cleanup not stored for line {LineId}", lineId);
        }
    }
}
