using System.Collections.Concurrent;
using SlideWorks.Core.Wheels;

namespace SlideWorks.WebApi.Tests.Support;

// The server's draw as a test names it: the picks queued, in turn, each a place among the entries still on. A spin nobody
// planned finds the queue empty and throws.
public sealed class FixedWheelDraw : IWheelDraw
{
    private readonly ConcurrentQueue<int> _picks = new();

    public void Queue(params int[] picks)
    {
        foreach (var pick in picks)
        {
            _picks.Enqueue(pick);
        }
    }

    public int Pick(int count)
        => _picks.TryDequeue(out var pick) ? pick : throw new InvalidOperationException("No pick is queued for this spin.");

    public double Land() => 0.2;
}
