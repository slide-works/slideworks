using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Features.LiveSpeech.Data;

// One final caption line heard in a Live run (L8). RunId is made per Live start; Seq counts within it. Text is kept only when
// the run keeps the transcript (D4), otherwise null. Never deleted. Written only under Features/LiveSpeech and Realtime/Captions.
public class CaptionLineRow
{
    public Guid Id { get; set; }

    public required string DeckId { get; set; }

    public Guid RunId { get; set; }

    public int Seq { get; set; }

    public required string Lang { get; set; }

    public int Slide { get; set; }

    public DateTimeOffset ReceivedAt { get; set; }

    public long HeardAtMs { get; set; }

    public int SttMs { get; set; }

    public required string SttModelId { get; set; }

    public double Confidence { get; set; }

    public string? Text { get; set; }

    // How cleanup ended for this line; null for lines from before cleanup existed. Written once per line (a later call overwrites).
    public CleanupOutcome? CleanupOutcome { get; set; }

    public string? CleanupModelId { get; set; }

    public int CleanupMs { get; set; }
}
