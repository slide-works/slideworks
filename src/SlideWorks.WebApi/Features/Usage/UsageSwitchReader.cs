using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Usage;

// Keeps UsageSwitch on what the admin chose: read before the server takes its first request, when an admin changes it on
// any pod (UsageChanged), and every minute for a pod that missed that. Waits on the system clock, whatever clock the app
// is given.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class UsageSwitchReader : BackgroundService
{
    private static readonly TimeSpan EVERY = TimeSpan.FromMinutes(1);

    private readonly UsageSwitch _admin;
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<UsageSwitchReader> _logger;
    private readonly IDisposable _subscription;

    // One read at a time, so an older answer never lands over a newer one.
    private readonly SemaphoreSlim _reading = new(1, 1);

    public UsageSwitchReader(UsageSwitch admin, IServiceScopeFactory scopes, IPodSignals signals, ILogger<UsageSwitchReader> logger)
    {
        _admin = admin;
        _scopes = scopes;
        _logger = logger;
        _subscription = signals.Subscribe<UsageChanged>(_ => ReadAsync(CancellationToken.None));
    }

    public override async Task StartAsync(CancellationToken cancellationToken)
    {
        await ReadAsync(cancellationToken);
        await base.StartAsync(cancellationToken);
    }

    // A failed read leaves the switch as it was: off at startup, and the last known answer after that.
    public async Task ReadAsync(CancellationToken cancellationToken)
    {
        await _reading.WaitAsync(cancellationToken);
        try
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            // No row: no admin has answered, and the counts are on.
            _admin.On = await db.UsageSettings.AsNoTracking().Select(row => (bool?)row.On).SingleOrDefaultAsync(cancellationToken) ?? true;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            _logger.LogWarning(e, "The feature counts switch could not be read; trying again in {Every}", EVERY);
        }
        finally
        {
            _reading.Release();
        }
    }

    public override void Dispose()
    {
        _subscription.Dispose();
        base.Dispose();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (true)
            {
                await Task.Delay(EVERY, TimeProvider.System, stoppingToken);
                await ReadAsync(stoppingToken);
            }
        }
        catch (OperationCanceledException)
        {
            // Stopping.
        }
    }

    public sealed class HostedSeam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<UsageSwitchReader>();
    }
}
