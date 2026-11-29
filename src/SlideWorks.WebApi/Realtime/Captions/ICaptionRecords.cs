using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Realtime.Captions;

// The stored record of each caption line and its deliveries (L9). Never throws: a failure is logged and swallowed.
public interface ICaptionRecords
{
    Task<Guid> LineAsync(string deckId, CaptionSegment segment, CaptionsRoomState room, DateTimeOffset receivedAt, CancellationToken cancellationToken);

    Task DeliveryAsync(Guid lineId, string lang, TranslationOutcome outcome, string? translateModelId, int translateMs, int sendMs, CancellationToken cancellationToken);
}
