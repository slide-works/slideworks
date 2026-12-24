using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Store;

// Two nodes on one database.
[NeedsPostgres]
public class DrawJobsRaceTests
{
    private static readonly TimeSpan DEADLINE = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan HOLD = TimeSpan.FromSeconds(1);
    private static readonly TimeSpan PAST_THE_HOLD = TimeSpan.FromSeconds(1.2);

    [Test]
    public async Task Claim_WhenTwoNodesAtOnce_ShouldGiveEachRowOnce()
    {
        await using var database = new QueueDatabase();
        var a = (await database.NodeAsync(DrawTimes.DEFAULT)).Jobs;
        var b = (await database.NodeAsync(DrawTimes.DEFAULT)).Jobs;
        var added = new List<long>();
        for (var row = 0; row < 40; row++)
        {
            added.Add(await a.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None));
        }

        // Four claimers a node, all started together and each going until it finds nothing.
        var start = new TaskCompletionSource();
        var claimers = new[] { a, b, a, b, a, b, a, b }.Select(jobs => Task.Run(async () =>
        {
            await start.Task;
            var taken = new List<long>();
            while (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None) is { } claim)
            {
                taken.Add(claim.Id);
            }
            return taken;
        })).ToList();
        start.SetResult();
        var claimed = (await Task.WhenAll(claimers)).SelectMany(ids => ids).ToList();

        claimed.ShouldBe(added, ignoreOrder: true);
    }

    [Test]
    public async Task Finish_WhenHoldWasTakenOver_ShouldRefuse()
    {
        await using var database = new QueueDatabase();
        var times = DrawTimes.DEFAULT with { Hold = HOLD };
        var slow = (await database.NodeAsync(times)).Jobs;
        var other = (await database.NodeAsync(times)).Jobs;
        var id = await slow.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var lost = (await slow.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await Task.Delay(PAST_THE_HOLD);
        var taken = (await other.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();

        (await slow.FinishAsync(id, lost.LeaseId, "draws/slow", null, CancellationToken.None)).ShouldBeFalse();

        (await other.FinishAsync(id, taken.LeaseId, "draws/other", null, CancellationToken.None)).ShouldBeTrue();
        (await slow.ReadAsync(id, CancellationToken.None)).ResultKey.ShouldBe("draws/other");
    }
}
