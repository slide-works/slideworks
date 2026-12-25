using Npgsql;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Store;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Store;

[NeedsPostgres]
public class DrawSignalsTests
{
    private static readonly TimeSpan DEADLINE = TimeSpan.FromMinutes(1);
    // A wait that only a notice can end in time: past SOON, a test has failed.
    private static readonly TimeSpan NEVER = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan SOON = TimeSpan.FromSeconds(10);

    [Test]
    public async Task Wait_WhenAnotherNodeFinishes_ShouldWakeBeforeTheNextLook()
    {
        await using var database = new QueueDatabase();
        var asking = (await database.NodeAsync(DrawTimes.DEFAULT)).Jobs;
        var drawing = (await database.NodeAsync(DrawTimes.DEFAULT)).Jobs;
        // Each notice of the setup is heard before the next step, so none is left to end the wait under test.
        var added = asking.WaitForChangeAsync(null, DrawLane.Other, NEVER, CancellationToken.None);
        var id = await asking.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        await Bounded.AwaitAsync(added, "The notice of the added row", SOON);
        var claimed = asking.WaitForChangeAsync(id, null, NEVER, CancellationToken.None);
        var claim = (await drawing.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await Bounded.AwaitAsync(claimed, "The notice of the claim", SOON);

        var finished = asking.WaitForChangeAsync(id, null, NEVER, CancellationToken.None);
        finished.IsCompleted.ShouldBeFalse();
        (await drawing.FinishAsync(id, claim.LeaseId, "draws/x", null, CancellationToken.None)).ShouldBeTrue();

        await Should.NotThrowAsync(() => Bounded.AwaitAsync(finished, "The wait for the finished row", SOON));
    }

    [Test]
    public async Task Wait_WhenTheListenerDrops_ShouldStillFinish()
    {
        await using var database = new QueueDatabase();
        var jobs = (await database.NodeAsync(DrawTimes.DEFAULT)).Jobs;
        var waiting = jobs.WaitForChangeAsync(null, DrawLane.Other, NEVER, CancellationToken.None);

        (await ListenersAsync(database, "pg_terminate_backend(pid)")).ShouldBe(1);

        // Woken when it listens again, because what was said meanwhile is lost.
        await Should.NotThrowAsync(() => Bounded.AwaitAsync(waiting, "The wait across the drop", SOON));
        var next = jobs.WaitForChangeAsync(null, DrawLane.Other, NEVER, CancellationToken.None);
        await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        await Should.NotThrowAsync(() => Bounded.AwaitAsync(next, "The wait after listening again", SOON));
    }

    [Test]
    public async Task Start_WhenPreviewsAreOff_ShouldNotListen()
    {
        await using var database = new QueueDatabase();
        await database.NodeAsync(DrawTimes.DEFAULT);
        (await ListenersAsync(database, "pid")).ShouldBe(1);

        await database.NodeAsync(DrawTimes.DEFAULT, on: false);

        (await ListenersAsync(database, "pid")).ShouldBe(1);
    }

    // How many listeners the database has, running perRow for each.
    private static async Task<int> ListenersAsync(QueueDatabase database, string perRow)
    {
        await using var connection = new NpgsqlConnection(new NpgsqlConnectionStringBuilder(database.ConnectionString) { Pooling = false }.ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"SELECT {perRow} FROM pg_stat_activity WHERE datname = current_database() AND application_name = @name", connection);
        command.Parameters.AddWithValue("name", DrawSignals.APPLICATION_NAME);
        await using var reader = await command.ExecuteReaderAsync();
        var rows = 0;
        while (await reader.ReadAsync())
        {
            rows++;
        }
        return rows;
    }
}
