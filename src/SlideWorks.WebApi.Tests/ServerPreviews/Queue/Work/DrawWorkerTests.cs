using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

public class DrawWorkerTests
{
    private static readonly TimeSpan Wait = DrawLimits.CALL;

    [Test]
    public async Task Loop_WhenTwoCallersDrawManySlides_ShouldTakeTurns()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Holds = _ => true;

        var first = DrawDeckAsync(node, "one");
        await node.LoggedAsync("draw slide one:1");
        var second = DrawDeckAsync(node, "two");
        await node.LoggedAsync("add 2");
        // Each caller adds its next slide before the drawing after it is let go.
        node.Engine.Release("slide one:1");
        await node.LoggedAsync("add 3");
        node.Engine.Release("slide two:1");
        await node.LoggedAsync("add 4");
        node.Engine.Release("slide one:2");
        node.Engine.Release("slide two:2");
        await Bounded.AwaitAsync(Task.WhenAll(first, second), "Both decks");

        node.Log.Snapshot().Where(entry => entry.StartsWith("draw ", StringComparison.Ordinal))
            .ShouldBe(["draw slide one:1", "draw slide two:1", "draw slide one:2", "draw slide two:2"]);
    }

    [Test]
    public async Task Loop_WhenTheBrowserWontStart_ShouldHandTheRowBackAndPause()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Failure = new RendererUnavailableException("Chromium failed to start: missing");
        var drawing = node.Draws.RenderCardAsync("deck", node.Limit);
        await node.LoggedAsync("handback 1 browserFailed=True True");
        await node.LoggedAsync("nothing Other lastResort=True");
        node.Log.Snapshot().Count(entry => entry == "draw card deck").ShouldBe(1);

        node.Clock.Advance(node.Times.LastResort);

        (await Should.ThrowAsync<RendererUnavailableException>(() => drawing)).Message.ShouldBe("Chromium failed to start: missing");
        node.Log.Snapshot().ShouldContain("claim 1 lastResort=True");
        node.Log.Snapshot().ShouldContain("fail 1 Unavailable Chromium failed to start: missing");

        // A minute later the node takes new rows at once again.
        node.Engine.Failure = null;
        node.Clock.Advance(node.Times.Pause);
        (await node.Draws.RenderCardAsync("deck", node.Limit)).ShouldBe(FakeRenderEngine.PNG);
        node.Log.Snapshot().ShouldContain("claim 2 lastResort=False");
    }

    [Test]
    public async Task Loop_WhenADrawingFails_ShouldLogNothingOfTheException()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Failure = new RenderingFailedException("image chart.png");

        await Should.ThrowAsync<RenderingFailedException>(() => node.Draws.RenderCardAsync("deck", node.Limit));

        node.Logged.Lines.ShouldContain(line => line.StartsWith("Drawing 1 in the Other lane failed: Rendering after 0 ms", StringComparison.Ordinal));
        node.Logged.Lines.ShouldNotContain(line => line.Contains("chart.png", StringComparison.Ordinal));
    }

    [Test]
    public async Task Loop_WhenAClaimThrowsOnce_ShouldGoOn()
    {
        await using var node = await QueueNode.StartAsync();
        node.Jobs.FailNextClaim(new InvalidOperationException("Host=db;Password=secret"));

        (await node.Draws.RenderCardAsync("deck", node.Limit)).ShouldBe(FakeRenderEngine.PNG);

        node.Logged.Lines.ShouldContain(line => line.Contains("drawing loop failed (InvalidOperationException)", StringComparison.Ordinal));
        node.Logged.Lines.ShouldNotContain(line => line.Contains("secret", StringComparison.Ordinal));
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Loop_WhenTheHoldIsLost_ShouldWriteNothing(bool engineIgnoresTheToken)
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Holds = name => name == "card deck";
        node.Engine.IgnoresTheToken = engineIgnoresTheToken;
        var id = await node.Queue.AddAsync(new CardWork("deck"), Wait, CancellationToken.None);
        await node.LoggedAsync("draw card deck");

        await node.Queue.CancelAsync(id);
        node.Clock.Advance(node.Times.Renew);
        await node.LoggedAsync("renew 1 False");
        await node.LoggedAsync("stopped card deck");
        node.Engine.Release("card deck");
        // The lane is free again once it has settled the next row.
        await node.Draws.RenderGenericCardAsync(node.Limit);

        node.Blobs.Puts.ShouldHaveSingleItem().ShouldStartWith("draws/2/");
        node.Log.Snapshot().ShouldNotContain(entry => entry.StartsWith("finish 1", StringComparison.Ordinal)
            || entry.StartsWith("fail 1", StringComparison.Ordinal) || entry.StartsWith("handback 1", StringComparison.Ordinal));
    }

    [Test]
    public async Task Stop_WhenDrawing_ShouldHandTheRowBack()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Holds = _ => true;
        var id = await node.Queue.AddAsync(new CardWork("deck"), Wait, CancellationToken.None);
        await node.LoggedAsync("draw card deck");

        await node.StopAsync();

        node.Log.Snapshot().ShouldContain("handback 1 browserFailed=False True");
        (await node.Queue.ReadAsync(id, CancellationToken.None)).State.ShouldBe(DrawState.Waiting);
        node.Blobs.Puts.ShouldBeEmpty();
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task Start_WhenTheSettingIsOnOrOff_ShouldClaimOnlyWhenOn(bool on)
    {
        await using var node = await QueueNode.StartAsync(on);
        await node.Queue.AddAsync(new CardWork("deck"), Wait, CancellationToken.None);

        // A stopped worker has done all it will do.
        if (on)
        {
            await node.LoggedAsync("finish 1 True");
        }
        await node.StopAsync();

        node.Log.Snapshot().Any(entry => entry.StartsWith("claim", StringComparison.Ordinal)).ShouldBe(on);
    }

    private static async Task DrawDeckAsync(QueueNode node, string deck)
    {
        for (var slide = 1; slide <= 2; slide++)
        {
            await node.Draws.RenderSlideAsync(deck, slide, null, Wait, node.Limit);
        }
    }
}
