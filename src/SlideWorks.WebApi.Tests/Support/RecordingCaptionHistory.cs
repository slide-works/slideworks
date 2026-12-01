using SlideWorks.WebApi.Realtime.Captions;

namespace SlideWorks.WebApi.Tests.Support;

// ICaptionHistory that keeps every line it is given, in order. It answers no catch-up lines.
public sealed class RecordingCaptionHistory : ICaptionHistory
{
    public CollectedItems<CaptionLine> Lines { get; } = new();

    public Task AddAsync(CaptionLine line, Guid runId)
    {
        Lines.Add(line);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<CaptionLine>> RecentAsync(string deckId, string group) => Task.FromResult<IReadOnlyList<CaptionLine>>([]);
}
