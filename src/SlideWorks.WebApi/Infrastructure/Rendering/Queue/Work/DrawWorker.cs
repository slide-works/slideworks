using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Previews;

namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

// This node's drawing: one loop per lane, so it draws at most one preview and one other thing at a time. A loop claims a
// row, renews its hold while drawing, stores the bytes and finishes it. A refused renewal stops the drawing and writes
// nothing; shutdown hands the row back. A node whose browser fails hands the row back and, for DrawTimes.Pause, claims
// only rows that have waited DrawTimes.LastResort, so another node gets them first; a row already handed back that way
// fails. Only with server previews on. A failed drawing logs its id, lane, error kind and time, and nothing of the
// exception: its message can hold slide text, file names or the render token.
public sealed class DrawWorker(
    IServiceProvider services,
    ServerPreviews previews,
    DrawTimes times,
    TimeProvider clock,
    IHostApplicationLifetime lifetime,
    ILogger<DrawWorker> logger) : BackgroundService
{
    // How long the writes that settle a row may take. Their own limit, because at shutdown the host's token is cancelled.
    private static readonly TimeSpan SETTLE_LIMIT = TimeSpan.FromSeconds(5);

    // What the direct path says when a page fails in a way it has no words for.
    private const string PAGE_ERROR = "page error";

    private IDrawJobs _jobs = null!;
    private IBlobStore _blobs = null!;

    // Both lanes share the one browser, so they share the pause. UTC ticks.
    private long _pausedUntil;

    public override Task StartAsync(CancellationToken cancellationToken)
    {
        if (!previews.On)
        {
            return Task.CompletedTask;
        }

        _jobs = services.GetRequiredService<IDrawJobs>();
        _blobs = services.GetRequiredService<IBlobStore>();
        return base.StartAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // A drawing opens pages of this app, so nothing is claimed before it listens.
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var registration = lifetime.ApplicationStarted.Register(() => started.TrySetResult());
        await using var abandoned = stoppingToken.Register(() => started.TrySetCanceled(stoppingToken));
        await started.Task;
        await Task.WhenAll(Enum.GetValues<DrawLane>().Select(lane => RunLaneAsync(lane, stoppingToken)));
    }

    private async Task RunLaneAsync(DrawLane lane, CancellationToken stopping)
    {
        while (!stopping.IsCancellationRequested)
        {
            try
            {
                var paused = clock.GetUtcNow().UtcTicks < Interlocked.Read(ref _pausedUntil);
                var job = await _jobs.ClaimAsync(lane, paused, stopping);
                if (job == null)
                {
                    await _jobs.WaitForChangeAsync(null, lane, times.Look, stopping);
                }
                else
                {
                    await HoldAsync(job, stopping);
                }
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested)
            {
                return;
            }
            catch (Exception error)
            {
                // The queue or the blob store failed. A row left held is claimed again when its hold runs out.
                LogLoopFailure(lane, error.GetType().Name);
                await Task.Delay(times.Look, stopping).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
            }
        }
    }

    private async Task HoldAsync(ClaimedJob job, CancellationToken stopping)
    {
        using var lost = new CancellationTokenSource();
        using var drawing = CancellationTokenSource.CreateLinkedTokenSource(stopping, lost.Token);
        using var settled = new CancellationTokenSource();
        var renewing = KeepHoldAsync(job, lost, settled.Token);
        try
        {
            await DrawAsync(job, drawing.Token, lost.Token, stopping);
        }
        finally
        {
            await settled.CancelAsync();
            await renewing;
        }
    }

    private async Task KeepHoldAsync(ClaimedJob job, CancellationTokenSource lost, CancellationToken settled)
    {
        while (!settled.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(times.Renew, clock, settled);
                if (!await _jobs.RenewAsync(job.Id, job.LeaseId, settled))
                {
                    await lost.CancelAsync();
                    return;
                }
            }
            catch (OperationCanceledException) when (settled.IsCancellationRequested)
            {
                return;
            }
            catch (Exception error)
            {
                // Tried again next time; the hold lasts several of these.
                LogRenewFailure(job.Id, error.GetType().Name);
            }
        }
    }

    private async Task DrawAsync(ClaimedJob job, CancellationToken drawing, CancellationToken lost, CancellationToken stopping)
    {
        DrawnResult drawn;
        var started = clock.GetTimestamp();
        try
        {
            await using var scope = services.CreateAsyncScope();
            drawn = await scope.ServiceProvider.GetRequiredService<DrawSteps>().DrawAsync(job.Work, drawing);
        }
        catch (Exception error)
        {
            // A drawing that was stopped can fail in any way, so why it stopped is asked first.
            if (lost.IsCancellationRequested)
            {
                return;
            }

            using var limit = new CancellationTokenSource(SETTLE_LIMIT);
            if (stopping.IsCancellationRequested)
            {
                await _jobs.HandBackAsync(job.Id, job.LeaseId, browserFailed: false, limit.Token);
                return;
            }

            await FailedAsync(job, error, clock.GetElapsedTime(started), limit.Token);
            return;
        }

        if (!lost.IsCancellationRequested)
        {
            await StoreAsync(job, drawn);
        }
    }

    private async Task StoreAsync(ClaimedJob job, DrawnResult drawn)
    {
        using var limit = new CancellationTokenSource(SETTLE_LIMIT);
        string? key = null;
        if (drawn.Bytes != null)
        {
            key = $"draws/{job.Id}/{job.LeaseId:N}";
            using var content = new MemoryStream(drawn.Bytes, writable: false);
            await _blobs.PutAsync(key, content, drawn.ContentType!, limit.Token);
        }

        if (!await _jobs.FinishAsync(job.Id, job.LeaseId, key, drawn.ResultJson, limit.Token) && key != null)
        {
            await _blobs.DeleteAsync(key, limit.Token);
        }
    }

    // A drawing that fails is not tried again, except on another node when this one's browser failed.
    private async Task FailedAsync(ClaimedJob job, Exception error, TimeSpan took, CancellationToken ct)
    {
        // Only the engines' own messages are kept in the row. A timeout can be Playwright's, whose message holds the
        // render token, and so can anything unexpected.
        var (kind, text) = error switch
        {
            RenderingFailedException failed => (DrawErrorKind.Rendering, failed.Reason),
            TimeoutException => (DrawErrorKind.TimedOut, DirectFailures.TimedOut(job.Work)),
            RendererUnavailableException => (DrawErrorKind.Unavailable, error.Message),
            InvalidDataException => (DrawErrorKind.InvalidData, error.Message),
            _ => (DrawErrorKind.Rendering, PAGE_ERROR),
        };
        LogDrawFailure(job.Id, job.Work.Lane, kind, (long)took.TotalMilliseconds);
        if (error is RendererUnavailableException)
        {
            Interlocked.Exchange(ref _pausedUntil, (clock.GetUtcNow() + times.Pause).UtcTicks);
            if (!job.HandedBack)
            {
                await _jobs.HandBackAsync(job.Id, job.LeaseId, browserFailed: true, ct);
                return;
            }
        }

        await _jobs.FailAsync(job.Id, job.LeaseId, kind, text, ct);
    }

    private void LogLoopFailure(DrawLane lane, string exceptionType) =>
        logger.LogError("The {Lane} drawing loop failed ({ExceptionType})", lane, exceptionType);

    private void LogRenewFailure(long jobId, string exceptionType) =>
        logger.LogWarning("Drawing {JobId}: the hold was not renewed ({ExceptionType})", jobId, exceptionType);

    private void LogDrawFailure(long jobId, DrawLane lane, DrawErrorKind kind, long milliseconds) =>
        logger.LogWarning("Drawing {JobId} in the {Lane} lane failed: {ErrorKind} after {Milliseconds} ms", jobId, lane, kind, milliseconds);
}
