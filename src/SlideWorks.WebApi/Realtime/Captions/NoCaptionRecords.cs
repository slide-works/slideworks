using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Realtime.Captions;

// TODO: store each line and delivery in the caption tables
[RegisterSingleton(For = typeof(ICaptionRecords))]
public sealed class NoCaptionRecords : ICaptionRecords
{
    public Task<Guid> LineAsync(string deckId, CaptionSegment segment, CaptionsRoomState room, DateTimeOffset receivedAt, CancellationToken cancellationToken)
        => Task.FromResult(Guid.Empty);

    public Task DeliveryAsync(Guid lineId, string lang, TranslationOutcome outcome, string? translateModelId, int translateMs, int sendMs, CancellationToken cancellationToken)
        => Task.CompletedTask;
}
