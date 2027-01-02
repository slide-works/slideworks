using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// How many more refreshes of each deck's phones FaultyRelay fails, and how many it was asked for.
public sealed class RefreshFaults
{
    private readonly Dictionary<string, int> _left = [];

    public CallCounter Asked { get; } = new();

    public void Fail(string deckId, int times = 1)
    {
        lock (_left)
        {
            _left[deckId] = times;
        }
    }

    public void Clear()
    {
        lock (_left)
        {
            _left.Clear();
        }
    }

    public bool Take(string deckId)
    {
        Asked.Record(deckId);
        lock (_left)
        {
            if (!_left.TryGetValue(deckId, out var left) || left == 0)
            {
                return false;
            }
            _left[deckId] = left - 1;
            return true;
        }
    }
}
