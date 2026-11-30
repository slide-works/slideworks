using SlideWorks.WebApi.Realtime.Captions;

namespace SlideWorks.WebApi.Tests.Support;

// ICaptionHistory that keeps every line it is given, in order. It answers no catch-up lines.
public sealed class RecordingCaptionHistory : ICaptionHistory
{
    public CollectedItems<CaptionLine> Lines { get; } = new();

    public void Add(CaptionLine line) => Lines.Add(line);

    public IReadOnlyList<CaptionLine> Recent(string deckId, string group) => [];
}
