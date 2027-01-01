using Microsoft.Extensions.DependencyInjection;
using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// The real lock, except that a test can have something happen when it is asked whether it is held.
public sealed class FinishingLock(IBackupLock inner) : IBackupLock
{
    public static Func<Task>? OnAsked { get; set; }

    public static void Wrap(IServiceCollection services)
    {
        var real = services.Last(d => d.ServiceType == typeof(IBackupLock));
        services.Remove(real);
        services.AddSingleton<IBackupLock>(provider => new FinishingLock((IBackupLock)real.ImplementationFactory!(provider)));
    }

    public Task<IBackupLease?> TryTakeAsync(CancellationToken cancellationToken) => inner.TryTakeAsync(cancellationToken);

    public async Task<bool> IsHeldAsync(CancellationToken cancellationToken)
    {
        if (OnAsked is { } asked)
        {
            await asked();
        }

        return await inner.IsHeldAsync(cancellationToken);
    }
}
