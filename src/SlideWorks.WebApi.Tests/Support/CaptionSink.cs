using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Captions;

namespace SlideWorks.WebApi.Tests.Support;

// IAudienceEvents that keeps the caption lines published, in order, for tests of the caption pipeline. Subscribe is never used.
public sealed class CaptionSink : IAudienceEvents
{
    public CollectedItems<CaptionLine> Lines { get; } = new();

    public Task PublishAsync(AudienceEvent audienceEvent)
    {
        if (audienceEvent is CaptionLine line)
        {
            Lines.Add(line);
        }
        return Task.CompletedTask;
    }

    public IDisposable Subscribe(string? deckId, Func<AudienceEvent, Task> handler) => throw new NotSupportedException();
}
