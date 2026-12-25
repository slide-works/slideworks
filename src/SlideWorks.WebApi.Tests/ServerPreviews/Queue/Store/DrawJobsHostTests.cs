using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Store;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Store;

// The registrations: a host with the setting on has the Postgres store, and its listener is started.
public class DrawJobsHostTests : PreviewsOnFixture
{
    protected override bool RealQueue => true;

    [Test]
    public async Task Wait_WhenTheHostAddsARow_ShouldHearIt()
    {
        var jobs = Factory.Services.GetRequiredService<IDrawJobs>();
        jobs.ShouldBeOfType<DrawJobs>();
        var heard = jobs.WaitForChangeAsync(null, DrawLane.Other, TimeSpan.FromMinutes(1), CancellationToken.None);

        await jobs.AddAsync(new CardWork(null), TimeSpan.FromMinutes(1), CancellationToken.None);

        await Should.NotThrowAsync(() => Bounded.AwaitAsync(heard, "The notice of the added row"));
    }
}
