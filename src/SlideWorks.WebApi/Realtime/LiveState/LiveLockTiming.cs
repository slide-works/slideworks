namespace SlideWorks.WebApi.Realtime.LiveState;

// Lock timing (C5): a 10 s lease renewed every 3 s, and a wait limit of 10 s. Registered as a service so a test can swap in
// shorter ones.
public sealed record LiveLockTiming(TimeSpan Lease, TimeSpan RenewEvery, TimeSpan WaitLimit)
{
    public static LiveLockTiming Default { get; } = new(TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(3), TimeSpan.FromSeconds(10));
}
