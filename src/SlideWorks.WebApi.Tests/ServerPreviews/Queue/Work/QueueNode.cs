using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;
using Previews = SlideWorks.WebApi.Features.Previews.ServerPreviews;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

// One node as AddServerDraws registers it, without a web app: the real callers' side and the real workers over the fake
// queue, on a clock that moves only when a test advances it.
public sealed class QueueNode : IAsyncDisposable
{
    private readonly IHost _host;
    private readonly CancellationTokenSource _limit = new(Bounded.DefaultLimit);

    private QueueNode(bool on, IHostedService? stopsFirst, string? renderTimeout)
    {
        Engine = new ScriptedRenderEngine(Log);
        var queue = new FakeDrawJobs(Clock, Times);
        Queue = queue;
        Jobs = new RecordingDrawJobs(queue, Log);
        var pages = new KnownPageSlides();
        // A bare host, so the worker starts and stops as it does in the app.
        var builder = Host.CreateEmptyApplicationBuilder(new HostApplicationBuilderSettings());
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            [Previews.SETTING] = on ? "true" : "false",
            [RenderOptions.TIMEOUT_SETTING] = renderTimeout,
        });
        builder.Logging.AddProvider(Logged);
        builder.Services
            .AddSingleton<Previews>()
            .AddSingleton(Times)
            .AddSingleton<TimeProvider>(Clock)
            .AddSingleton<IDrawJobs>(Jobs)
            .AddSingleton<IBlobStore>(Blobs)
            .AddSingleton<IRenderEngine>(Engine)
            .AddSingleton<IDraftEngine>(Drafts)
            .AddSingleton<IPageSlideSource>(pages)
            .AddSingleton<IPreviewFiles>(pages)
            .AddServerDraws();
        if (stopsFirst != null)
        {
            // Registered after the worker, so the host stops it before it.
            builder.Services.AddSingleton(stopsFirst);
        }
        _host = builder.Build();
    }

    public DrawTimes Times { get; } = DrawTimes.DEFAULT with { Look = TimeSpan.FromMilliseconds(20) };

    public FakeTimeProvider Clock { get; } = new(TimeProvider.System.GetUtcNow());

    // What the engine drew and what was done to the queue, in order.
    public Inbox<string> Log { get; } = new();

    // Every line the node logged, as formatted, with anything of its exception.
    public CapturedLog Logged { get; } = new();

    public ScriptedRenderEngine Engine { get; }

    public FakeDraftEngine Drafts { get; } = new();

    public MemoryBlobStore Blobs { get; } = new();

    public FakeDrawJobs Queue { get; }

    public RecordingDrawJobs Jobs { get; }

    // For calls a test waits on: the clock here stands still, so only real time ends one that is never drawn.
    public CancellationToken Limit => _limit.Token;

    public IServerDraws Draws => _host.Services.GetRequiredService<IServerDraws>();

    // The worker's own run, which ends when it has stopped claiming and drawing.
    public Task Working => _host.Services.GetServices<IHostedService>().OfType<DrawWorker>().Single().ExecuteTask!;

    public static async Task<QueueNode> StartAsync(bool on = true, IHostedService? stopsFirst = null, string? renderTimeout = null)
    {
        var node = new QueueNode(on, stopsFirst, renderTimeout);
        await node._host.StartAsync();
        return node;
    }

    // As the host stops it: with a token that is already cancelled when the shutdown has no time left.
    public Task StopAsync() => Bounded.AwaitAsync(_host.StopAsync(CancellationToken.None), "Stopping the node");

    public Task LoggedAsync(string entry) => Log.FirstAsync(logged => logged == entry, entry);

    public async ValueTask DisposeAsync()
    {
        await StopAsync();
        _host.Dispose();
        _limit.Dispose();
    }
}
