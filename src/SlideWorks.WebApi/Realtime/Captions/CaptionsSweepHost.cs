using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime.Captions;

// Runs CaptionsReconnectSweep.SweepAsync on every pod every 30 s. The room and the pod heartbeats live in Redis on real time, so
// this waits on the system clock, whatever clock the app is given.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class CaptionsSweepHost(CaptionsReconnectSweep sweep) : BackgroundService
{
    public static readonly TimeSpan EVERY = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(EVERY, TimeProvider.System);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await sweep.SweepAsync();
            }
        }
        catch (OperationCanceledException)
        {
            // Stopping.
        }
    }
}
