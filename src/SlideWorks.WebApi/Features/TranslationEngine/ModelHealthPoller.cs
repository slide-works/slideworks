using System.Net;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// Checks every configured model's GET {Endpoint}/health (SW-943 K7) once at start, in the background, and then every
// ModelHealthOptions.Interval on the injected TimeProvider's timer; each check is cancelled after ModelHealthOptions.Timeout
// on the same clock. A 200 answer is Up. Anything else (another status, no connection, a timeout) is Down, and DownSince
// stays at the first failure of the current run until a check answers 200. A model that no check has answered is Unknown,
// which routing treats as up. StartAsync doesn't wait for the first check. It runs as one instance, as IModelHealth and as
// the hosted service, so a test resolves it with GetServices<IHostedService>().OfType<ModelHealthPoller>() or as itself.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IModelHealth), Factory = typeof(HealthSeam))]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class ModelHealthPoller(
    TranslationModelCatalogue catalogue,
    IHttpClientFactory clients,
    TimeProvider time,
    ILogger<ModelHealthPoller> logger) : IModelHealth, IHostedService, IDisposable
{
    private static readonly ModelHealthStatus _unknown = new(ModelHealthState.Unknown, null);

    private readonly Lock _gate = new();
    private readonly Dictionary<string, ModelHealthStatus> _statuses = new(StringComparer.Ordinal);
    private readonly SemaphoreSlim _polling = new(1, 1);
    private ITimer? _timer;
    private int _disposed;

    public ModelHealthStatus StatusOf(string modelId)
    {
        lock (_gate)
        {
            return _statuses.GetValueOrDefault(modelId, _unknown);
        }
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (Volatile.Read(ref _disposed) != 0)
        {
            return Task.CompletedTask;
        }
        _timer = time.CreateTimer(state => _ = PollInBackgroundAsync(), null, ModelHealthOptions.Interval, ModelHealthOptions.Interval);
        _ = PollInBackgroundAsync();
        return Task.CompletedTask;
    }

    // Safe to call twice, and after Dispose.
    public Task StopAsync(CancellationToken cancellationToken)
    {
        Interlocked.Exchange(ref _timer, null)?.Dispose();
        return Task.CompletedTask;
    }

    // Safe to call twice, in either order with StopAsync. A poll still running when this disposes finds the semaphore gone;
    // PollInBackgroundAsync logs that and the timer, now disposed, never polls again.
    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 0)
        {
            Interlocked.Exchange(ref _timer, null)?.Dispose();
            _polling.Dispose();
        }
    }

    // Polls every model once, all at the same time. Polls never overlap: one that starts while another runs waits for it.
    public async Task PollOnceAsync(CancellationToken cancellationToken)
    {
        await _polling.WaitAsync(cancellationToken);
        try
        {
            await Task.WhenAll(catalogue.Models.Select(model => CheckAsync(model, cancellationToken)));
        }
        finally
        {
            _polling.Release();
        }
    }

    // Runs on a timer or at start, so nothing it throws may escape: a failed poll is logged and the next one tries again.
    private async Task PollInBackgroundAsync()
    {
        if (Volatile.Read(ref _disposed) != 0)
        {
            return;
        }
        try
        {
            await PollOnceAsync(CancellationToken.None);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Polling the translation models' health failed; the next poll tries again");
        }
    }

    private async Task CheckAsync(TranslationModelOptions model, CancellationToken cancellationToken)
    {
        var up = false;
        try
        {
            using var timeout = new CancellationTokenSource(ModelHealthOptions.Timeout, time);
            using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeout.Token);
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{model.Endpoint.TrimEnd('/')}/health");
            using var response = await clients.CreateClient(TranslationHttp.CLIENT_NAME).SendAsync(request, HttpCompletionOption.ResponseHeadersRead, linked.Token);
            up = response.StatusCode == HttpStatusCode.OK;
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            // No connection, or no answer in time: the model is down.
        }
        Record(model.Id, up);
    }

    private void Record(string modelId, bool up)
    {
        ModelHealthStatus? before;
        ModelHealthStatus after;
        lock (_gate)
        {
            before = _statuses.GetValueOrDefault(modelId);
            var downSince = before is { State: ModelHealthState.Down } ? before.DownSince : time.GetUtcNow();
            after = up ? new ModelHealthStatus(ModelHealthState.Up, null) : new ModelHealthStatus(ModelHealthState.Down, downSince);
            _statuses[modelId] = after;
        }
        if (before?.State != after.State)
        {
            logger.LogInformation("Translation model {ModelId} is {State}", modelId, after.State);
        }
    }

    public sealed class HealthSeam : IComponentFactory<IModelHealth>
    {
        public IModelHealth Build(IComponentResolver c) => c.Resolve<ModelHealthPoller>();
    }

    public sealed class HostedSeam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<ModelHealthPoller>();
    }
}
