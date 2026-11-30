using System.Collections.Concurrent;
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
    private readonly CancellationTokenSource _shutdown = new();
    private readonly ConcurrentDictionary<Task, byte> _running = new();
    private readonly ConcurrentDictionary<Task, byte> _background = new();
    private readonly Lock _lifecycle = new();
    private ITimer? _timer;
    private int _disposed;
    private bool _freed;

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
        _timer = time.CreateTimer(state => StartBackgroundPoll(), null, ModelHealthOptions.Interval, ModelHealthOptions.Interval);
        StartBackgroundPoll();
        return Task.CompletedTask;
    }

    // Stops the timer, cancels the polls still running and returns once they have ended, so nothing is in flight when the host
    // goes on to dispose this. A caller that gives up waiting (its token) leaves them to end on their own. Safe to call twice,
    // and after Dispose.
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        Interlocked.Exchange(ref _timer, null)?.Dispose();
        var polls = CancelPollsAsync();
        var gaveUp = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using (cancellationToken.Register(() => gaveUp.TrySetResult()))
        {
            if (await Task.WhenAny(polls, gaveUp.Task) != polls)
            {
                cancellationToken.ThrowIfCancellationRequested();
            }
        }
        // The polls won: observe them, so a failure is not left unobserved.
        await polls;
    }

    // Safe to call twice, in either order with StopAsync. Cancels the polls still running; the semaphore and the shutdown
    // token go when the last of them has ended (at once when none is running), so a poll never releases a disposed
    // semaphore. The timer, now disposed, never polls again.
    public void Dispose()
    {
        lock (_lifecycle)
        {
            if (Volatile.Read(ref _disposed) != 0)
            {
                return;
            }
            Volatile.Write(ref _disposed, 1);
        }
        Interlocked.Exchange(ref _timer, null)?.Dispose();
        _ = CancelPollsAsync();
        FreeWhenIdle();
    }

    private Task CancelPollsAsync()
    {
        try
        {
            _shutdown.Cancel();
        }
        catch (ObjectDisposedException)
        {
            // Freed already: nothing is left running.
        }
        return Task.WhenAll(_running.Keys);
    }

    // Disposed and no poll running: the one place the semaphore and the shutdown source are destroyed.
    private void FreeWhenIdle()
    {
        lock (_lifecycle)
        {
            if (Volatile.Read(ref _disposed) == 0 || !_running.IsEmpty || _freed)
            {
                return;
            }
            _freed = true;
        }
        _polling.Dispose();
        _shutdown.Dispose();
    }

    // Polls every model once, all at the same time. Polls never overlap: one that starts while another runs waits for it.
    public async Task PollOnceAsync(CancellationToken cancellationToken)
    {
        // Registered before anything is touched, so a stop or dispose that comes now waits for this poll, and a poll that
        // comes after a dispose is refused.
        var done = new TaskCompletionSource();
        lock (_lifecycle)
        {
            ObjectDisposedException.ThrowIf(Volatile.Read(ref _disposed) != 0, this);
            _running[done.Task] = 0;
        }
        try
        {
            using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, _shutdown.Token);
            await _polling.WaitAsync(linked.Token);
            try
            {
                await Task.WhenAll(catalogue.Models.Select(model => CheckAsync(model, linked.Token)));
            }
            finally
            {
                _polling.Release();
            }
        }
        finally
        {
            _running.TryRemove(done.Task, out _);
            done.SetResult();
            FreeWhenIdle();
        }
    }

    // Ends when every poll started in the background has finished, its failure logged. Nothing a background poll throws
    // escapes, so this never faults; it is what a caller awaits before reading the logs.
    public Task BackgroundPollsAsync() => Task.WhenAll(_background.Keys);

    private void StartBackgroundPoll()
    {
        var ended = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        _background[ended.Task] = 0;
        _ = PollAndMarkAsync(ended);
    }

    private async Task PollAndMarkAsync(TaskCompletionSource ended)
    {
        try
        {
            await PollInBackgroundAsync();
        }
        finally
        {
            _background.TryRemove(ended.Task, out _);
            ended.SetResult();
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
        catch (Exception e) when (e is OperationCanceledException or ObjectDisposedException && _shutdown.IsCancellationRequested)
        {
            // Stopping: the poll was cancelled on purpose.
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
