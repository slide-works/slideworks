using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.LiveSpeech.Data;

// One line delivered to the audience in one language (L8). Outcome is the translation's, or Translated for a line sent as
// heard. Never deleted. Written only under Features/LiveSpeech and Realtime/Captions.
public class CaptionDeliveryRow
{
    public Guid Id { get; set; }

    public Guid LineId { get; set; }

    public required string Lang { get; set; }

    public TranslationOutcome Outcome { get; set; }

    // Null when the line was delivered as heard.
    public string? TranslateModelId { get; set; }

    public int TranslateMs { get; set; }

    public int SendMs { get; set; }
}
