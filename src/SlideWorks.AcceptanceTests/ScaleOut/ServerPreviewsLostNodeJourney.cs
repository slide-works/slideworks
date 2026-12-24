using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// A node that shuts down while it draws someone's preview (SW-1720). A node that dies without a word is the queue's
// lost-hold test.
[TestFixture]
[CancelAfter(240_000)]
public class ServerPreviewsLostNodeJourney : ServerPreviewsJourney
{
    private const int SLIDES = 6;

    // Criteria: a call on pod A draws 6 slides while only pod B's worker runs. B's worker stops partway and A's starts: the
    // call still answers with a picture of every slide.
    [Test]
    public async Task TryPage_WhenANodeStops_ShouldStillFinish()
    {
        var workerA = WorkerOf(Pods.A);
        var workerB = WorkerOf(Pods.B);
        await workerA.StopAsync(CancellationToken.None);
        await using var agent = await Pods.A.ConnectAgentAsync(TestUser.Sam);
        const string text = "# Release numbers\n\nSix numbers, one a slide.";
        var previewId = PreviewIdOf(await StepsUploadUrlAsync(agent, text));
        using var sam = HttpAs(Pods.A, TestUser.Sam);

        var call = CallForPicturesAsync(agent, "try_page", new()
        {
            ["text"] = text,
            ["title"] = "Release numbers",
            ["slides"] = Enumerable.Range(1, SLIDES).Select(n => Quote($"Release 4.{n} shipped.")).ToArray(),
        });
        await PreviewWhenAsync(sam, previewId, view => Drawn(view) > 0 || call.IsCompleted);
        // A call that has already answered has nothing left to hand over. A tool error fails here with its own words.
        var early = call.IsCompleted ? (await call).Json.GetRawText() : null;
        early.ShouldBeNull("try_page answered before a worker could be stopped");
        await workerB.StopAsync(CancellationToken.None);

        // No worker runs now, so what isn't drawn yet can only be drawn by A.
        var left = await PreviewWhenAsync(sam, previewId, _ => true);
        Drawn(left).ShouldBeInRange(1, SLIDES - 1, "B had to stop with slides still to draw");
        await workerA.StartAsync(CancellationToken.None);

        var (answer, pictures) = await call;
        Numbers(answer, "pictures").ShouldBe(Enumerable.Range(1, SLIDES).ToArray(), answer.GetRawText());
        pictures.Count.ShouldBe(SLIDES);
        answer.GetProperty("refused").GetArrayLength().ShouldBe(0, answer.GetRawText());
        answer.GetProperty("not_drawn").GetArrayLength().ShouldBe(0, answer.GetRawText());
    }

    private static DrawWorker WorkerOf(TwoPodApp.Pod pod) => pod.Services.GetServices<IHostedService>().OfType<DrawWorker>().Single();
}
