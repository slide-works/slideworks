using System.Collections.Concurrent;

namespace SlideWorks.WebApi.Tests.DeckFiles;

public sealed class BlobProbe
{
    private readonly ConcurrentQueue<string> _keys = new();

    public IReadOnlyCollection<string> Keys => _keys;

    public void Put(string key) => _keys.Enqueue(key);

    public void Forget() => _keys.Clear();

    // Runs once a put has stored its blob: throwing here is a put whose answer was lost.
    public Action? AfterPut { get; set; }

    // Reads a put's content in place of the store, which then keeps nothing.
    public Func<Stream, Task>? ReadInstead { get; set; }
}
