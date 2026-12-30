using SlideWorks.WebApi.Features.Templates.Layouts;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

public class QueuedDrawsTests
{
    private static readonly TimeSpan Wait = DrawLimits.CALL;

    private static IEnumerable<TestCaseData> Refusals() =>
    [
        new(new RenderingFailedException("image chart.png"), DrawErrorKind.Rendering, "Rendering failed: image chart.png"),
        new(new TimeoutException("navigating to /render#token=secret"), DrawErrorKind.TimedOut, "Rendering timed out"),
        new(new InvalidDataException("The font could not be decoded"), DrawErrorKind.InvalidData, "The font could not be decoded"),
        new(new InvalidOperationException("goto /render#token=secret"), DrawErrorKind.Rendering, "Rendering failed: page error"),
    ];

    [Test]
    public async Task RenderSlide_WhenOn_ShouldReturnWhatTheEngineDrew()
    {
        await using var node = await QueueNode.StartAsync();

        var slide = await node.Draws.RenderSlideAsync("deck", 2, null, Wait, node.Limit);

        slide.Png.ShouldBe(FakeRenderEngine.PNG);
        slide.Findings.ShouldBe([ScriptedRenderEngine.Finding]);
        node.Log.Snapshot().ShouldContain("add 1");
        node.Log.Snapshot().ShouldContain("finish 1 True");
    }

    [TestCaseSource(nameof(Refusals))]
    public async Task RenderSlide_WhenTheEngineRefuses_ShouldThrowTheSameMessage(Exception refusal, DrawErrorKind kind, string message)
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Failure = refusal;

        var thrown = await Should.ThrowAsync<Exception>(() => node.Draws.RenderSlideAsync("deck", 1, null, Wait, node.Limit));

        thrown.Message.ShouldBe(message);
        thrown.GetType().ShouldBe(kind == DrawErrorKind.Rendering ? typeof(RenderingFailedException) : refusal.GetType());
        node.Log.Snapshot().Count(entry => entry == "draw slide deck:1").ShouldBe(1);
        node.Log.Snapshot().ShouldContain(entry => entry.StartsWith($"fail 1 {kind} ", StringComparison.Ordinal));
        node.Log.Snapshot().ShouldNotContain(entry => entry.Contains("secret", StringComparison.Ordinal));
        node.Queue.Ids.ShouldBeEmpty();
    }

    [Test]
    public async Task RenderSlide_WhenTheWaitEnds_ShouldCancelTheRow()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Holds = _ => true;
        var drawing = node.Draws.RenderSlideAsync("deck", 1, null, Wait, node.Limit);
        await node.LoggedAsync("draw slide deck:1");

        node.Clock.Advance(Wait);

        (await Should.ThrowAsync<TimeoutException>(() => drawing)).Message.ShouldBe("Rendering timed out");
        node.Log.Snapshot().ShouldContain("cancel 1");
        node.Queue.Ids.ShouldBeEmpty();
    }

    [Test]
    public async Task RenderSlide_WhenTheCallerGivesUpAndTheNodeDrawsOn_ShouldDeleteWhatTheNodeWrote()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Holds = _ => true;
        node.Engine.IgnoresTheToken = true;
        using var caller = new CancellationTokenSource();
        var drawing = node.Draws.RenderSlideAsync("deck", 1, null, Wait, caller.Token);
        await node.LoggedAsync("draw slide deck:1");
        await caller.CancelAsync();
        await Should.ThrowAsync<OperationCanceledException>(() => drawing);

        node.Engine.Release("slide deck:1");

        await node.LoggedAsync("finish 1 False");
        await Bounded.UntilAsync(() => Task.FromResult(node.Blobs.Keys.Count == 0), "Deleting the refused bytes");
        node.Blobs.Puts.Count.ShouldBe(1);
        node.Queue.Ids.ShouldBeEmpty();
    }

    [Test]
    public async Task RenderCard_WhenThePreviewLaneIsBusy_ShouldStillDraw()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Holds = name => name.StartsWith("slide", StringComparison.Ordinal);
        var slide = node.Draws.RenderSlideAsync("deck", 1, null, Wait, node.Limit);
        await node.LoggedAsync("draw slide deck:1");

        var card = await node.Draws.RenderCardAsync("deck", node.Limit);

        card.ShouldBe(FakeRenderEngine.PNG);
        slide.IsCompleted.ShouldBeFalse();
        node.Engine.Release("slide deck:1");
        (await slide).Png.ShouldBe(FakeRenderEngine.PNG);
    }

    [Test]
    public async Task Draw_WhenDone_ShouldLeaveNoRowAndNoBlob()
    {
        await using var node = await QueueNode.StartAsync();
        var draws = node.Draws;
        var none = node.Limit;

        (await draws.RenderCardAsync("deck", none)).ShouldBe(FakeRenderEngine.PNG);
        (await draws.RenderGenericCardAsync(none)).ShouldBe(FakeRenderEngine.PNG);
        (await draws.RenderPdfAsync("deck", none)).ShouldBe(FakeRenderEngine.PDF);
        (await draws.MeasureFontAsync([1, 2, 3], none)).ShouldBe(FakeRenderEngine.WIDTH / 3.0);
        (await draws.RenderSlideAsync("deck", 1, "th", Wait, none)).Png.ShouldBe(FakeRenderEngine.PNG);
        (await draws.RenderPageSlideAsync(new PageSlideWork("pv_1", 1, 3), Wait, none)).Png.ShouldBe(FakeRenderEngine.PNG);
        var picture = await draws.RenderPictureAsync(new PictureWork(Guid.NewGuid(), "{}", null, null, "{}", ["a.png"]), Wait, none);

        (picture.Width, picture.Height).ShouldBe((FakeRenderEngine.WIDTH, FakeRenderEngine.HEIGHT));
        node.Drafts.Slides.ShouldHaveSingleItem().Number.ShouldBe(3);
        node.Drafts.Pictures.ShouldHaveSingleItem().Files.ShouldHaveSingleItem().Name.ShouldBe("pictures/a.png");
        node.Blobs.Puts.Count.ShouldBe(7);
        node.Blobs.Keys.ShouldBeEmpty();
        node.Queue.Ids.ShouldBeEmpty();
    }

    [Test]
    public async Task RenderLayout_WhenDone_ShouldReturnThePictureAndEveryFinding()
    {
        await using var node = await QueueNode.StartAsync();
        var box = new LayoutBox(120, 150, 1800, 1204);
        node.Drafts.Measurement = new([new("safeArea", "maximum", "line", box, "line is too tall")], ["state: late"]);

        var layout = await node.Draws.RenderLayoutAsync(new LayoutWork("tpl_1", "{}"), Wait, node.Limit);

        layout.Png.ShouldBe(FakeRenderEngine.PNG);
        layout.Measurement.Findings.ShouldHaveSingleItem().ShouldBe(node.Drafts.Measurement.Findings[0]);
        layout.Measurement.NotChecked.ShouldBe(["state: late"]);
        node.Drafts.Layouts.ShouldHaveSingleItem().ShouldBe(new LayoutDrawing("tpl_1", "{}"));
        node.Blobs.Keys.ShouldBeEmpty();
        node.Queue.Ids.ShouldBeEmpty();
    }

    [Test]
    public async Task MeasureFont_WhenTheEngineRefuses_ShouldDeleteTheFontsBytes()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Failure = new InvalidDataException("The font could not be decoded");

        await Should.ThrowAsync<InvalidDataException>(() => node.Draws.MeasureFontAsync([1], node.Limit));

        node.Blobs.Puts.ShouldHaveSingleItem();
        node.Blobs.Keys.ShouldBeEmpty();
    }

    [TestCase("cancel")]
    [TestCase("read")]
    [TestCase("delete")]
    [TestCase("remove")]
    public async Task Draw_WhenClearingUpFailsAfterASuccess_ShouldStillReturnThePicture(string step)
    {
        await using var node = await QueueNode.StartAsync();
        FailClearing(node, step);

        (await node.Draws.RenderCardAsync("deck", node.Limit)).ShouldBe(FakeRenderEngine.PNG);

        ShouldHaveLeftTheRow(node);
    }

    [TestCase("cancel")]
    [TestCase("read")]
    [TestCase("remove")]
    public async Task Draw_WhenClearingUpFailsAfterARefusal_ShouldStillThrowTheRefusal(string step)
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Failure = new RenderingFailedException("image chart.png");
        FailClearing(node, step);

        var thrown = await Should.ThrowAsync<RenderingFailedException>(() => node.Draws.RenderCardAsync("deck", node.Limit));

        thrown.Reason.ShouldBe("image chart.png");
        ShouldHaveLeftTheRow(node);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task MeasureFont_WhenTheFontsBytesWontGo_ShouldKeepTheRowAndTheAnswer(bool refused)
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Failure = refused ? new InvalidDataException("The font could not be decoded") : null;
        node.Blobs.FailsDeletes = true;

        var measuring = node.Draws.MeasureFontAsync([1], node.Limit);

        if (refused)
        {
            await Should.ThrowAsync<InvalidDataException>(() => measuring);
        }
        else
        {
            (await measuring).ShouldBe(FakeRenderEngine.WIDTH / 3.0);
        }

        ShouldHaveLeftTheRow(node);
    }

    [Test]
    public async Task RenderPageSlide_WhenANewerRunStarted_ShouldSayItWasReplaced()
    {
        await using var node = await QueueNode.StartAsync();

        var thrown = await Should.ThrowAsync<RenderingFailedException>(
            () => node.Draws.RenderPageSlideAsync(new PageSlideWork("pv_1", 2, 1), Wait, node.Limit));

        thrown.Reason.ShouldBe(DrawSteps.REPLACED);
        node.Drafts.Slides.ShouldBeEmpty();
        node.Queue.Ids.ShouldBeEmpty();
    }

    private static void FailClearing(QueueNode node, string step)
    {
        node.Jobs.FailingClearStep = step;
        node.Blobs.FailsDeletes = step == "delete";
    }

    private static void ShouldHaveLeftTheRow(QueueNode node)
    {
        node.Queue.Ids.ShouldBe([1L]);
        node.Logged.Lines.ShouldContain(line => line.StartsWith("Drawing 1: not cleared away (IOException)", StringComparison.Ordinal));
        node.Logged.Lines.ShouldNotContain(line => line.Contains("secret", StringComparison.Ordinal));
    }
}
