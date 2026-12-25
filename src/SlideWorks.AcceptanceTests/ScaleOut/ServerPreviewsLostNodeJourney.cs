using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Previews.Data;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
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

    // B draws one slide and is then held in the middle of the next, so it has a drawing in hand when it stops.
    private readonly ServerPreviewsDraftHold _hold = new();

    protected override Action<IServiceCollection> ServicesOfB => services => services.AddSingleton<IStartupFilter>(_hold);

    // Before the pods stop, whatever the test left held.
    [TearDown]
    public void LetGo() => _hold.Release();

    // Criteria: a call on pod A draws 6 slides while only pod B's worker runs. B's worker stops while it draws one and A's
    // starts: B hands that drawing back, and the call still answers with a picture of every slide.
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
        var holding = await Task.WhenAny(_hold.Held, Task.Delay(TimeSpan.FromMilliseconds(DRAW_TIMEOUT)));
        holding.ShouldBe(_hold.Held, "B never asked for its second draft page");
        var held = (await DrawJobsAsync()).Where(job => job.State == DrawState.Drawing).ShouldHaveSingleItem();
        await workerB.StopAsync(CancellationToken.None);

        // No worker runs now, and the hold is far from running out: only B's hand-back can have left the row like this.
        var handedBack = (await DrawJobsAsync()).Where(job => job.Id == held.Id).ShouldHaveSingleItem();
        handedBack.State.ShouldBe(DrawState.Waiting, "B hands back what it was drawing");
        handedBack.LeaseId.ShouldBeNull();
        handedBack.Attempts.ShouldBe(0);
        _hold.Release();
        await workerA.StartAsync(CancellationToken.None);

        var (answer, pictures) = await call;
        Numbers(answer, "pictures").ShouldBe(Enumerable.Range(1, SLIDES).ToArray(), answer.GetRawText());
        pictures.Count.ShouldBe(SLIDES);
        answer.GetProperty("refused").GetArrayLength().ShouldBe(0, answer.GetRawText());
        answer.GetProperty("not_drawn").GetArrayLength().ShouldBe(0, answer.GetRawText());
    }

    private async Task<List<DrawJob>> DrawJobsAsync()
    {
        await using var scope = Pods.A.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>().DrawJobs.AsNoTracking().ToListAsync();
    }

    private static DrawWorker WorkerOf(TwoPodApp.Pod pod) => pod.Services.GetServices<IHostedService>().OfType<DrawWorker>().Single();
}
