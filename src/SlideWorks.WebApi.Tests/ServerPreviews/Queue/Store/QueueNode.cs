using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Store;
using SlideWorks.WebApi.Infrastructure.Setup;
using Previews = SlideWorks.WebApi.Features.Previews.ServerPreviews;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Store;

// One node's side of the queue on a database: its store and its listener, as a host builds them.
public sealed class QueueNode : IAsyncDisposable
{
    private QueueNode(DrawJobs jobs, DrawSignals signals)
    {
        Jobs = jobs;
        Signals = signals;
    }

    public DrawJobs Jobs { get; }

    public DrawSignals Signals { get; }

    public static async Task<QueueNode> StartAsync(string database, DrawTimes times, bool on = true)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                [StorageSettings.DB_CONNECTION] = database,
                [Previews.SETTING] = on ? "true" : "false",
            })
            .Build();
        var signals = new DrawSignals(new Previews(configuration), configuration, NullLogger<DrawSignals>.Instance);
        await signals.StartAsync(CancellationToken.None);
        return new QueueNode(new DrawJobs(configuration, times, signals), signals);
    }

    public async ValueTask DisposeAsync()
    {
        await Signals.DisposeAsync();
        await Jobs.DisposeAsync();
    }
}
