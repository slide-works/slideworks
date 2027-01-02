namespace SlideWorks.WebApi.Features.Usage;

// Sent through IPodSignals after an admin changes the switch: every pod, the sender included, reads the row again. It
// carries nothing; a pod that misses it catches up within a minute (UsageSwitchReader). Publish Instance.
public sealed record UsageChanged
{
    public static readonly UsageChanged Instance = new();
}
