namespace SlideWorks.WebApi.Realtime.LiveState;

// Pod heartbeat timing (C5): a 15 s TTL renewed every 5 s. Registered as a service so a test can swap in shorter ones.
public sealed record LivePodsTiming(TimeSpan Ttl, TimeSpan Every)
{
    public static LivePodsTiming Default { get; } = new(TimeSpan.FromSeconds(15), TimeSpan.FromSeconds(5));
}
