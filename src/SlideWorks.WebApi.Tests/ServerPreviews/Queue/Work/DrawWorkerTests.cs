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

        node.Blobs.Puts.ShouldHaveSingleItem().ShouldStartWith("draws/2-");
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

    [Test]
    public async Task Stop_WhenTheHostIsStillStoppingOtherServices_ShouldHandTheRowBackAndClaimNoMore()
    {
        var slow = new SlowStop();
        await using var node = await QueueNode.StartAsync(stopsFirst: slow);
        node.Engine.Holds = _ => true;
        await node.Queue.AddAsync(new CardWork("deck"), Wait, CancellationToken.None);
        await node.LoggedAsync("draw card deck");

        var stopping = node.StopAsync();
        try
        {
            await Bounded.AwaitAsync(node.Working, "The worker ending while the host is still stopping");
            var later = await node.Queue.AddAsync(new DeckSlideWork("deck", 1, null), Wait, CancellationToken.None);

            stopping.IsCompleted.ShouldBeFalse();
            node.Log.Snapshot().ShouldContain("handback 1 browserFailed=False True");
            node.Log.Snapshot().Where(entry => entry.StartsWith("claim ", StringComparison.Ordinal)).ShouldBe(["claim 1 lastResort=False"]);
            (await node.Queue.ReadAsync(later, CancellationToken.None)).State.ShouldBe(DrawState.Waiting);
        }
        finally
        {
            slow.Release();
        }

        await stopping;
    }

    [Test]
    public async Task Store_WhenTheUploadIsSlow_ShouldKeepTheHoldAndFinish()
    {
        await using var node = await QueueNode.StartAsync();
        var uploading = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        node.Blobs.BeforePut = async ct =>
        {
            await using var stopped = ct.Register(() => release.TrySetCanceled(ct));
            uploading.TrySetResult();
            await release.Task;
        };
        await node.Queue.AddAsync(new PdfWork("deck"), Wait, CancellationToken.None);
        await Bounded.AwaitAsync(uploading.Task, "The upload");

        // Longer than a settling write may take, well inside the drawing's own limit.
        node.Clock.Advance(node.Times.Renew);
        await node.LoggedAsync("renew 1 True");
        release.TrySetResult();

        await node.LoggedAsync("finish 1 True");
        node.Blobs.Keys.ShouldHaveSingleItem().ShouldStartWith("draws/1-");
    }

    [Test]
    public async Task Store_WhenTheUploadThrows_ShouldLeaveNoBlob()
    {
        await using var node = await QueueNode.StartAsync();
        node.Blobs.PutFailure = new IOException("the store failed");

        await node.Queue.AddAsync(new CardWork("deck"), Wait, CancellationToken.None);

        await LoopFailedAsync(node);
        node.Blobs.Puts.ShouldHaveSingleItem();
        node.Blobs.Keys.ShouldBeEmpty();
    }

    [Test]
    public async Task Store_WhenFinishThrowsBeforeCommitting_ShouldLeaveNoBlob()
    {
        await using var node = await QueueNode.StartAsync();
        node.Jobs.FinishFailure = (new IOException("the database failed"), false);

        await node.Queue.AddAsync(new CardWork("deck"), Wait, CancellationToken.None);

        await LoopFailedAsync(node);
        node.Blobs.Puts.ShouldHaveSingleItem();
        node.Blobs.Keys.ShouldBeEmpty();
    }

    [Test]
    public async Task Store_WhenFinishThrowsAfterCommitting_ShouldLeaveTheCallerItsBytes()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Holds = _ => true;
        node.Jobs.FinishFailure = (new IOException("the connection dropped"), true);
        var id = await node.Queue.AddAsync(new CardWork("deck"), Wait, CancellationToken.None);
        node.Engine.Release("card deck");

        await LoopFailedAsync(node);

        var row = await node.Queue.ReadAsync(id, CancellationToken.None);
        row.State.ShouldBe(DrawState.Done);
        node.Blobs.Keys.ShouldBe([row.ResultKey!]);
    }

    [Test]
    public async Task Store_WhenTheRowCantBeReadEither_ShouldLeaveTheBytes()
    {
        await using var node = await QueueNode.StartAsync();
        node.Jobs.FinishFailure = (new IOException("the database failed"), false);
        node.Jobs.ReadFailure = new IOException("the database failed");

        await node.Queue.AddAsync(new CardWork("deck"), Wait, CancellationToken.None);

        await LoopFailedAsync(node);
        node.Blobs.Keys.ShouldHaveSingleItem();
        node.Logged.Lines.ShouldContain(line => line.StartsWith("Drawing 1: its bytes were left in the blob store (IOException)", StringComparison.Ordinal));
    }

    [Test]
    public async Task Store_WhenTheCallerGivesUpDuringTheUpload_ShouldLeaveNoBlobAndLogNoFailure()
    {
        await using var node = await QueueNode.StartAsync();
        var uploading = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var stopped = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        node.Blobs.BeforePut = async ct =>
        {
            await using var cancelled = ct.Register(() => stopped.TrySetResult());
            uploading.TrySetResult();
            await release.Task;
        };
        node.Blobs.PutFailure = new IOException("the store gave up");
        using var caller = CancellationTokenSource.CreateLinkedTokenSource(node.Limit);
        var drawing = node.Draws.RenderCardAsync("deck", caller.Token);
        await Bounded.AwaitAsync(uploading.Task, "The upload");
        await caller.CancelAsync();
        await Should.ThrowAsync<OperationCanceledException>(() => drawing);

        node.Clock.Advance(node.Times.Renew);
        await Bounded.AwaitAsync(stopped.Task, "The upload being cancelled");
        release.TrySetResult();
        // The lane is free again once it has settled this one.
        await node.Draws.RenderGenericCardAsync(node.Limit);

        node.Blobs.Puts.Count.ShouldBe(2);
        node.Blobs.Keys.ShouldBeEmpty();
        node.Logged.Lines.ShouldNotContain(line => line.Contains("drawing loop failed", StringComparison.Ordinal));
    }

    [Test]
    public async Task Start_WhenOffWithATimeoutThatCantBeRead_ShouldStart()
    {
        await using var node = await QueueNode.StartAsync(on: false, renderTimeout: "20s");

        node.Working.ShouldBeNull();
    }

    [Test]
    public async Task Loop_WhenTheFontCantBeMeasured_ShouldFailAtOnceAndNotPause()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Failure = new RendererUnavailableException("The font could not be measured") { OnlyThisDrawing = true };

        var thrown = await Should.ThrowAsync<RendererUnavailableException>(() => node.Draws.MeasureFontAsync([1], node.Limit));

        thrown.Message.ShouldBe("The font could not be measured");
        node.Log.Snapshot().ShouldContain("fail 1 Unavailable The font could not be measured");
        node.Log.Snapshot().ShouldNotContain(entry => entry.StartsWith("handback ", StringComparison.Ordinal));
        node.Engine.Failure = null;
        await node.Draws.RenderCardAsync("deck", node.Limit);
        node.Log.Snapshot().ShouldContain("claim 2 lastResort=False");
    }

    [Test]
    public async Task Loop_WhenADrawingFailsUnexpectedly_ShouldLogItsType()
    {
        await using var node = await QueueNode.StartAsync();
        node.Engine.Failure = new InvalidOperationException("goto /render#token=secret");

        await Should.ThrowAsync<RenderingFailedException>(() => node.Draws.RenderCardAsync("deck", node.Limit));

        node.Logged.Lines.ShouldContain(line => line.StartsWith("Drawing 1 failed unexpectedly (InvalidOperationException)", StringComparison.Ordinal));
        node.Logged.Lines.ShouldNotContain(line => line.Contains("secret", StringComparison.Ordinal));
    }

    // The loop logs this once it has finished tidying up after what was thrown.
    private static Task LoopFailedAsync(QueueNode node) => Bounded.UntilAsync(
        () => Task.FromResult(node.Logged.Lines.Any(line => line.Contains("drawing loop failed (IOException)", StringComparison.Ordinal))),
        "The loop logging the failure");

    private static async Task DrawDeckAsync(QueueNode node, string deck)
    {
        for (var slide = 1; slide <= 2; slide++)
        {
            await node.Draws.RenderSlideAsync(deck, slide, null, Wait, node.Limit);
        }
    }
}
