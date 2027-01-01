using SlideWorks.Core.Wheels;

namespace SlideWorks.UnitTest.Wheels;

// The picks a test names, in turn. A spin nobody planned finds the queue empty and throws.
public sealed class QueuedDraw(params int[] picks) : IWheelDraw
{
    private readonly Queue<int> _picks = new(picks);

    private readonly List<int> _counts = [];

    // How many entries each draw was over.
    public IReadOnlyList<int> Counts => _counts;

    public int Pick(int count)
    {
        _counts.Add(count);
        return _picks.Dequeue();
    }

    public double Land() => 0.2;
}
