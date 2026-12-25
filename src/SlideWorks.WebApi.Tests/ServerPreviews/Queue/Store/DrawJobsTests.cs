using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Store;

// The contract against the Postgres store: a database per test, so each starts with an empty queue, and real time,
// because the store reads the database's clock.
[NeedsPostgres]
public class DrawJobsTests : DrawJobsContract
{
    private readonly List<QueueDatabase> _databases = [];

    protected override async Task<IDrawJobs> NewQueueAsync(DrawTimes times)
    {
        var database = new QueueDatabase();
        _databases.Add(database);
        return (await database.NodeAsync(times)).Jobs;
    }

    protected override Task PassAsync(TimeSpan time) => Task.Delay(time);

    [TearDown]
    public async Task DropDatabases()
    {
        foreach (var database in _databases)
        {
            await database.DisposeAsync();
        }
        _databases.Clear();
    }

    [Test]
    public async Task Claim_WhenLastResort_ShouldTakeOnlyRowsThatWaited()
    {
        var jobs = await NewQueueAsync(DrawTimes.DEFAULT with { LastResort = TimeSpan.FromSeconds(2) });
        var id = await jobs.AddAsync(new PdfWork("deck"), TimeSpan.FromMinutes(1), CancellationToken.None);

        (await jobs.ClaimAsync(DrawLane.Other, true, CancellationToken.None)).ShouldBeNull();
        await PassAsync(TimeSpan.FromSeconds(2.2));

        (await jobs.ClaimAsync(DrawLane.Other, true, CancellationToken.None)).ShouldNotBeNull().Id.ShouldBe(id);
    }
}
