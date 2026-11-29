using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// One caption delivery with the speech-to-text facts of its line, the input of the latency table.
public sealed record SpeechDeliverySample(Guid LineId, string SttModelId, int SttMs, string? TranslateModelId, TranslationOutcome Outcome, int TranslateMs, int SendMs);
