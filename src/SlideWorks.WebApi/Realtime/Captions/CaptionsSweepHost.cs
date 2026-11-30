using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime.Captions;

// Runs CaptionsReconnectSweep.SweepAsync on every pod every 30 s. The room and the pod heartbeats live in Redis on real time, so
// this waits on the system clock, whatever clock the app is given.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class CaptionsSweepHost(CaptionsReconnectSweep sweep, ILogger<CaptionsSweepHost> logger) : BackgroundService
{
    public static readonly TimeSpan EVERY = TimeSpan.FromSeconds(30);

    // One sweep. A Redis outage is a warning, not the end of the service (D19): the next tick tries again.
    public async Task TickAsync()
    {
        try
        {
            await sweep.SweepAsync();
        }
        catch (LiveUnavailableException e)
        {
            logger.LogWarning(e, "The captions sweep could not reach live state; trying again in {Every}", EVERY);
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(EVERY, TimeProvider.System);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await TickAsync();
            }
        }
        catch (OperationCanceledException)
        {
            // Stopping.
        }
    }
}
