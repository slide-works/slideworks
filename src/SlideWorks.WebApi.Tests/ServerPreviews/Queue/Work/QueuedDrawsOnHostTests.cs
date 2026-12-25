using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

public class QueuedDrawsOnHostTests : PreviewsOnFixture
{
    [Test]
    public async Task Draw_WhenTheHostIsOn_ShouldGoThroughItsWorkers()
    {
        var draws = Factory.Services.GetRequiredService<IServerDraws>();
        var queue = Factory.Services.GetRequiredService<FakeDrawJobs>();

        var slide = await draws.RenderSlideAsync("deck", 1, null, DrawLimits.CALL, CancellationToken.None);

        slide.Png.ShouldBe(FakeRenderEngine.PNG);
        Factory.Services.GetRequiredService<FakeRenderEngine>().Calls.ShouldContain("slide:deck:1");
        queue.Ids.ShouldBeEmpty();
        (await queue.AddAsync(new CardWork(null), DrawLimits.CALL, CancellationToken.None)).ShouldBe(2);
    }
}
