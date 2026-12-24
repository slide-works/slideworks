using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// Checks every self-hosted model's GET {Endpoint}/health (SW-943 K7) once at start, in the background, and then every
// ModelHealthOptions.Interval on the injected TimeProvider's timer; each check is cancelled after ModelHealthOptions.Timeout
// on the same clock. A 200 answer is Up. Anything else (another status, no connection, a timeout) is Down, and DownSince
// stays at the first failure of the current run until a check answers 200. A model that no check has answered is Unknown,
// which routing treats as up. StartAsync doesn't wait for the first check. It runs as one instance, as IModelHealth and as
// the hosted service, so a test resolves it with GetServices<IHostedService>().OfType<ModelHealthPoller>() or as itself.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IModelHealth), Factory = typeof(HealthSeam))]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class ModelHealthPoller(
    TranslationModels models,
    OpenRouterSettings openRouter,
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
    private readonly Lock _lifecycle = new();
    private ITimer? _timer;
    private int _disposed;
    private bool _freed;

    private OpenRouterKeyCheck _openRouterKey = OpenRouterKeyCheck.NotChecked;

    public OpenRouterKeyCheck OpenRouterKey
    {
        get
        {
            lock (_gate)
            {
                return _openRouterKey;
            }
        }
    }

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
        _timer = time.CreateTimer(state => Tick(), null, ModelHealthOptions.Interval, Timeout.InfiniteTimeSpan);
        _ = PollInBackgroundAsync();
        return Task.CompletedTask;
    }

    // Each tick sets the next one, so a clock that jumps ahead gets one poll. A periodic timer would fire once for every
    // interval it skipped: 86,400 polls when a test steps its clock 30 days.
    private void Tick()
    {
        _timer?.Change(ModelHealthOptions.Interval, Timeout.InfiniteTimeSpan);
        _ = PollInBackgroundAsync();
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

    // Reloads the model list (the 30 s backstop for models added on another pod, SW-1261 C3) and then polls every self-hosted
    // model once, all at the same time, and then the OpenRouter models through one /key call (C7). A reload that fails is
    // logged and the poll checks the old list. Polls never overlap: one that starts while another runs waits for it.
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
                await ReloadModelsAsync(linked.Token);
                var snapshot = models.Models;
                await Task.WhenAll(snapshot.Where(model => model.OpenRouter == null).Select(model => CheckAsync(model, linked.Token)));
                await CheckOpenRouterAsync([.. snapshot.Where(model => model.OpenRouter != null).Select(model => model.Id)], linked.Token);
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

    // A database failure never stops the health check: it is logged and the old list is used.
    private async Task ReloadModelsAsync(CancellationToken cancellationToken)
    {
        try
        {
            await models.ReloadAsync(cancellationToken);
        }
        catch (Exception e) when (e is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            logger.LogError(e, "Reloading the translation models failed; checking the models already loaded");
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
        logger.LogDebug("A background poll of the translation models' health ended");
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
        Record(model.Id, up ? null : ModelDownCause.Unreachable);
    }

    // C7's poll steps 3 to 5. No key: every OpenRouter model is NoKey and no request goes out. With a key, one GET /key
    // answers for all of them. With no OpenRouter model nothing is asked and the credit stays as it was.
    private async Task CheckOpenRouterAsync(IReadOnlyList<string> modelIds, CancellationToken cancellationToken)
    {
        if (modelIds.Count == 0)
        {
            return;
        }
        if (openRouter.ApiKey is not { } key)
        {
            SetCredit(OpenRouterKeyCheck.NotChecked);
            RecordAll(modelIds, ModelDownCause.NoKey);
            return;
        }
        var (cause, credit) = await AskKeyAsync(key, cancellationToken);
        if (credit != null)
        {
            SetCredit(credit);
        }
        RecordAll(modelIds, cause);
    }

    // The cause is null when the key is good. The credit is null when the old one stays.
    private async Task<(ModelDownCause? Cause, OpenRouterKeyCheck? Credit)> AskKeyAsync(string key, CancellationToken cancellationToken)
    {
        try
        {
            using var timeout = new CancellationTokenSource(ModelHealthOptions.Timeout, time);
            using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeout.Token);
            using var request = new HttpRequestMessage(HttpMethod.Get, OpenRouterApi.KEY_URL);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            using var response = await clients.CreateClient(OpenRouterHttp.CLIENT_NAME).SendAsync(request, HttpCompletionOption.ResponseHeadersRead, linked.Token);
            switch (response.StatusCode)
            {
                case HttpStatusCode.Unauthorized:
                    return (ModelDownCause.KeyRefused, OpenRouterKeyCheck.NotChecked);
                case HttpStatusCode.PaymentRequired:
                    return (ModelDownCause.OutOfCredit, new OpenRouterKeyCheck(true, 0m));
                case HttpStatusCode.OK:
                    return ReadKeyAnswer(await response.Content.ReadAsStringAsync(linked.Token));
                default:
                    return (ModelDownCause.Unreachable, null);
            }
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            // No connection, or no answer in time: the credit stays as it was.
            return (ModelDownCause.Unreachable, null);
        }
    }

    // Reads only data.limit_remaining, which must be a number or null; every other field is ignored.
    private static (ModelDownCause? Cause, OpenRouterKeyCheck? Credit) ReadKeyAnswer(string body)
    {
        (ModelDownCause? Cause, OpenRouterKeyCheck? Credit) malformed = (ModelDownCause.BadAnswer, null);
        try
        {
            using var document = JsonDocument.Parse(body);
            if (document.RootElement is not { ValueKind: JsonValueKind.Object } root
                || !root.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object
                || !data.TryGetProperty("limit_remaining", out var remaining))
            {
                return malformed;
            }
            switch (remaining.ValueKind)
            {
                case JsonValueKind.Null:
                    return (null, new OpenRouterKeyCheck(true, null));
                case JsonValueKind.Number when remaining.TryGetDecimal(out var value):
                    return value <= 0m ? (ModelDownCause.OutOfCredit, new OpenRouterKeyCheck(true, 0m)) : (null, new OpenRouterKeyCheck(true, value));
                default:
                    return malformed;
            }
        }
        catch (JsonException)
        {
            return malformed;
        }
    }

    private void SetCredit(OpenRouterKeyCheck credit)
    {
        lock (_gate)
        {
            _openRouterKey = credit;
        }
    }

    private void RecordAll(IReadOnlyList<string> modelIds, ModelDownCause? cause)
    {
        foreach (var id in modelIds)
        {
            Record(id, cause);
        }
    }

    // A null cause is Up. DownSince stays at the first failure of the current run, whatever the cause.
    private void Record(string modelId, ModelDownCause? cause)
    {
        ModelHealthStatus? before;
        ModelHealthStatus after;
        lock (_gate)
        {
            before = _statuses.GetValueOrDefault(modelId);
            var downSince = before is { State: ModelHealthState.Down } ? before.DownSince : time.GetUtcNow();
            after = cause is { } why ? new ModelHealthStatus(ModelHealthState.Down, downSince, why) : new ModelHealthStatus(ModelHealthState.Up, null);
            _statuses[modelId] = after;
        }
        if (before is null || before.State != after.State || before.Cause != after.Cause)
        {
            logger.LogInformation("Translation model {ModelId} is {State} ({Cause})", modelId, after.State, after.Cause);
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
