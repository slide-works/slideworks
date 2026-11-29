namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// Delivered lines of the last 30 days for one (speech model, translation model) pair (L5). TranslateModelId is null for
// lines delivered as heard, which have no translate times.
public sealed record AdminSpeechLatencyRow(
    string SttModelId,
    string? TranslateModelId,
    int Lines,
    int? SttP50Ms,
    int? TranslateP50Ms,
    int? TranslateP95Ms,
    int? SendP50Ms,
    int? SendP95Ms,
    int NotTranslatedPercent);
