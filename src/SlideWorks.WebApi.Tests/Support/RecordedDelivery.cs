using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support;

// One DeliveryAsync a RecordingCaptionRecords was given.
public sealed record RecordedDelivery(Guid LineId, string Lang, TranslationOutcome Outcome, string? ModelId, int TranslateMs);
