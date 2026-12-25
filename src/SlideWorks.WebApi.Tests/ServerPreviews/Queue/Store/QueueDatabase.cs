using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Store;

// A database with an empty queue and the nodes on it. Disposing stops the nodes and drops the database.
public sealed class QueueDatabase : IAsyncDisposable
{
    private readonly List<QueueNode> _nodes = [];

    public string ConnectionString { get; } = TestDb.Clone();

    public async Task<QueueNode> NodeAsync(DrawTimes times, bool on = true)
    {
        var node = await QueueNode.StartAsync(ConnectionString, times, on);
        _nodes.Add(node);
        return node;
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var node in _nodes)
        {
            await node.DisposeAsync();
        }
        TestDb.Drop(ConnectionString);
    }
}
