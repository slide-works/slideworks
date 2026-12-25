using System.Globalization;
using Npgsql;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Store;

// This node's ear on the queue: one connection of its own that listens on the CHANNEL and wakes whoever waits for that
// row or lane. A dropped connection is opened again after a growing pause, and then every waiter is woken, because notices
// sent meanwhile are lost. Waiters also give up after atMost, so a lost notice costs no more than that.
public sealed class DrawSignals(ServerPreviews previews, IConfiguration configuration, ILogger<DrawSignals> logger)
    : IHostedService, IAsyncDisposable
{
    public const string CHANNEL = "slideworks_draws";
    public const string APPLICATION_NAME = "slideworks-draw-signals";

    private static readonly TimeSpan FIRST_PAUSE = TimeSpan.FromMilliseconds(250);
    private static readonly TimeSpan LONGEST_PAUSE = TimeSpan.FromSeconds(30);
    private const int KEEP_ALIVE_SECONDS = 30;

    private readonly Lock _gate = new();
    private readonly List<(long? Id, DrawLane? Lane, TaskCompletionSource Changed)> _waiters = [];
    private readonly CancellationTokenSource _stop = new();
    private Task _listening = Task.CompletedTask;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (!previews.On)
        {
            return;
        }
        // Listening before the host has started, so nothing added from then on goes unheard.
        var connection = await ListenAsync(cancellationToken);
        _listening = KeepListeningAsync(connection, _stop.Token);
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        if (!_stop.IsCancellationRequested)
        {
            await _stop.CancelAsync();
        }
        await _listening;
    }

    public async Task WaitAsync(long? jobId, DrawLane? lane, TimeSpan atMost, CancellationToken ct)
    {
        var changed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            _waiters.Add((jobId, lane, changed));
        }
        using var done = CancellationTokenSource.CreateLinkedTokenSource(ct);
        try
        {
            // Real time, not the injected clock: a clock a test holds still must not hold a wait.
            await Task.WhenAny(changed.Task, Task.Delay(atMost, TimeProvider.System, done.Token));
            ct.ThrowIfCancellationRequested();
        }
        finally
        {
            await done.CancelAsync();
            lock (_gate)
            {
                _waiters.RemoveAll(waiter => waiter.Changed == changed);
            }
        }
    }

    public async ValueTask DisposeAsync()
    {
        await StopAsync(CancellationToken.None);
        _stop.Dispose();
    }

    private async Task<NpgsqlConnection> ListenAsync(CancellationToken ct)
    {
        var settings = new NpgsqlConnectionStringBuilder(configuration[StorageSettings.DB_CONNECTION])
        {
            ApplicationName = APPLICATION_NAME,
            Pooling = false,
            // So a connection the network has dropped without a word is noticed.
            KeepAlive = KEEP_ALIVE_SECONDS,
        };
        var connection = new NpgsqlConnection(settings.ConnectionString);
        try
        {
            connection.Notification += (_, notice) => Heard(notice.Payload);
            await connection.OpenAsync(ct);
            await using var listen = new NpgsqlCommand($"LISTEN {CHANNEL}", connection);
            await listen.ExecuteNonQueryAsync(ct);
            return connection;
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }

    private async Task KeepListeningAsync(NpgsqlConnection? connection, CancellationToken ct)
    {
        var pause = FIRST_PAUSE;
        while (!ct.IsCancellationRequested)
        {
            try
            {
                if (connection is null)
                {
                    connection = await ListenAsync(ct);
                    pause = FIRST_PAUSE;
                    Wake(_ => true);
                }
                await connection.WaitAsync(ct);
            }
            catch (Exception exception) when (!ct.IsCancellationRequested)
            {
                logger.LogWarning(exception, "Lost the drawing queue's notices; listening again in {Pause}", pause);
                if (connection is not null)
                {
                    await connection.DisposeAsync();
                    connection = null;
                }
                // A stop ends the pause without throwing.
                await Task.WhenAny(Task.Delay(pause, TimeProvider.System, ct));
                pause = TimeSpan.FromTicks(Math.Min(pause.Ticks * 2, LONGEST_PAUSE.Ticks));
            }
            catch (Exception) when (ct.IsCancellationRequested)
            {
                break;
            }
        }
        if (connection is not null)
        {
            await connection.DisposeAsync();
        }
    }

    // The payload is "<job id> <lane>".
    private void Heard(string payload)
    {
        var parts = payload.Split(' ');
        var id = long.Parse(parts[0], CultureInfo.InvariantCulture);
        var lane = Enum.Parse<DrawLane>(parts[1]);
        Wake(waiter => waiter.Id == id || waiter.Lane == lane);
    }

    private void Wake(Func<(long? Id, DrawLane? Lane), bool> waits)
    {
        lock (_gate)
        {
            foreach (var waiter in _waiters.Where(w => waits((w.Id, w.Lane))))
            {
                waiter.Changed.TrySetResult();
            }
        }
    }
}
