namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// Lines of the last 30 days cleaned by one cleanup model, counted once per line (never per delivery), over lines whose
// cleanup outcome is set and not Off. CleanedPercent is Cleaned, DroppedPercent is Empty, FallbackPercent is TimedOut plus
// Failed, each of those lines and rounded. P50Ms and P95Ms are null when there are no lines.
public sealed record AdminCleanupRow(string ModelId, int Lines, int? P50Ms, int? P95Ms, int CleanedPercent, int DroppedPercent, int FallbackPercent);
