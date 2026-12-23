using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Live;

public sealed class PresentationStartSpy(Gate gate) : IPresentationObserver
{
    private readonly Lock _gate = new();
    private readonly List<string> _started = [];

    public IReadOnlyList<string> Started
    {
        get
        {
            lock (_gate)
            {
                return [.. _started];
            }
        }
    }

    public Task OnChangedAsync(PresentationState state)
    {
        lock (_gate)
        {
            _started.Add(state.DeckId);
        }
        return gate.PassAsync(state.DeckId);
    }
}
