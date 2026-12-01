using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
public class InMemoryPodSignalsTests : PodSignalsContract
{
    protected override IPodSignals Signals { get; } = new InMemoryPodSignals(new PodSignalHandlers(NullLogger<PodSignalHandlers>.Instance));
}
