using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// What the package answers while the host is stopping.
public sealed class StoppingTrigger : IBackupTrigger
{
    public Task<BackupTriggerResult> RequestAsync(
        BackupTriggerKind kind, string? requestedBy, DateTimeOffset? scheduledFor, CancellationToken cancellationToken) =>
        Task.FromResult(new BackupTriggerResult(null, BackupRefusal.Stopping));
}
