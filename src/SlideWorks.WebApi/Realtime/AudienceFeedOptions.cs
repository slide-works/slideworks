using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime;

// The audience feed's timing, a service so a test can swap in another.
[RegisterSingleton]
public sealed class AudienceFeedOptions
{
    // How long one seat's group change may take under the feed lease. Waited on the injected TimeProvider.
    public TimeSpan GroupChangeLimit { get; init; } = TimeSpan.FromSeconds(3);
}
