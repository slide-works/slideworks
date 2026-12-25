using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue;

public class FakeDrawJobsTests : DrawJobsContract
{
    private readonly FakeTimeProvider _clock = new();

    protected override Task<IDrawJobs> NewQueueAsync(DrawTimes times) => Task.FromResult<IDrawJobs>(new FakeDrawJobs(_clock, times));

    protected override Task PassAsync(TimeSpan time)
    {
        _clock.Advance(time);
        return Task.CompletedTask;
    }

    [Test]
    public async Task Wait_WhenTheRowChanges_ShouldReturnAtOnce()
    {
        var jobs = new FakeDrawJobs(_clock, DrawTimes.DEFAULT);
        var id = await jobs.AddAsync(new PdfWork("deck"), TimeSpan.FromMinutes(1), CancellationToken.None);
        var wait = jobs.WaitForChangeAsync(id, null, TimeSpan.FromHours(1), CancellationToken.None);
        wait.IsCompleted.ShouldBeFalse();

        await jobs.CancelAsync(id);

        (await Task.WhenAny(wait, Task.Delay(TimeSpan.FromSeconds(10)))).ShouldBe(wait);
    }
}
