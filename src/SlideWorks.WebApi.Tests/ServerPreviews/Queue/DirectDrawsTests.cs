using SlideWorks.WebApi.Features.Images.Drafts;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue;

public class DirectDrawsTests : ApiTestFixture
{
    [Test]
    public async Task RenderSlide_WhenOff_ShouldCallTheEngineOnce()
    {
        var draws = Factory.Services.GetRequiredService<IServerDraws>();
        using var scope = Factory.Services.CreateScope();

        var slide = await draws.RenderSlideAsync("deck", 2, "th", TimeSpan.Zero, CancellationToken.None);

        draws.ShouldBeOfType<DirectDraws>();
        scope.ServiceProvider.GetRequiredService<IDraftPictures>().ShouldBeOfType<NoDraftPictures>();
        slide.Png.ShouldBe(FakeRenderEngine.PNG);
        Factory.Services.GetRequiredService<FakeRenderEngine>().Calls.ShouldBe(["slide:deck:2:th"]);
    }

    [Test]
    public async Task RenderLayout_WhenOneIsAlreadyBeingDrawn_ShouldBeBusyAndThenDrawTheNext()
    {
        var engine = new HeldLayouts();
        using var draws = new DirectDraws(new FakeRenderEngine(), engine);
        var work = new LayoutWork("tpl_1", "{}");
        var first = draws.RenderLayoutAsync(work, TimeSpan.Zero, CancellationToken.None);

        await Should.ThrowAsync<DrawBusyException>(() => draws.RenderLayoutAsync(work, TimeSpan.Zero, CancellationToken.None));
        engine.Finish.SetResult();
        await first;

        (await draws.RenderLayoutAsync(work, TimeSpan.Zero, CancellationToken.None)).Png.ShouldBe(FakeRenderEngine.PNG);
    }
}
