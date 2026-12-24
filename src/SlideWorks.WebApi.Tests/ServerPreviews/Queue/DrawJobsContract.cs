using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue;

// What every IDrawJobs does. A subclass gives an empty queue with the times asked for, and lets time pass on the clock
// that queue reads.
public abstract class DrawJobsContract
{
    private static readonly DrawTimes TIMES = DrawTimes.DEFAULT with { Hold = TimeSpan.FromSeconds(2), LastResort = TimeSpan.FromSeconds(2) };
    // Within a hold, but two of them are longer than one.
    private static readonly TimeSpan MOST_OF_A_HOLD = TimeSpan.FromSeconds(1.4);
    private static readonly TimeSpan PAST_A_HOLD = TimeSpan.FromSeconds(2.2);
    private static readonly TimeSpan DEADLINE = TimeSpan.FromMinutes(1);

    protected abstract Task<IDrawJobs> NewQueueAsync(DrawTimes times);

    protected abstract Task PassAsync(TimeSpan time);

    [Test]
    public async Task Claim_WhenRowsWait_ShouldTakeThemInTheOrderAdded()
    {
        var jobs = await NewQueueAsync(TIMES);
        var first = await jobs.AddAsync(new DeckSlideWork("deck", 1, null), DEADLINE, CancellationToken.None);
        var second = await jobs.AddAsync(new DeckSlideWork("deck", 2, null), DEADLINE, CancellationToken.None);

        var one = (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        var two = (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();

        second.ShouldBeGreaterThan(first);
        one.Id.ShouldBe(first);
        one.Work.ShouldBe(new DeckSlideWork("deck", 1, null));
        one.HandedBack.ShouldBeFalse();
        two.Id.ShouldBe(second);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Claim_WhenAnotherLaneHasRows_ShouldTakeOnlyItsOwn()
    {
        var jobs = await NewQueueAsync(TIMES);
        var card = await jobs.AddAsync(new CardWork("deck"), DEADLINE, CancellationToken.None);

        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldBeNull();
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull().Id.ShouldBe(card);
    }

    [Test]
    public async Task Finish_WhenHeld_ShouldKeepTheResultAndRefuseASecondWrite()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var claim = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();

        (await jobs.FinishAsync(id, Guid.NewGuid(), "draws/x", null, CancellationToken.None)).ShouldBeFalse();
        (await jobs.FinishAsync(id, claim.LeaseId, "draws/y", "{}", CancellationToken.None)).ShouldBeTrue();
        (await jobs.FailAsync(id, claim.LeaseId, DrawErrorKind.Rendering, "late", CancellationToken.None)).ShouldBeFalse();

        (await jobs.ReadAsync(id, CancellationToken.None)).ShouldBe(new DrawJobState(DrawState.Done, "draws/y", "{}", null, null));
        await jobs.RemoveAsync(id);
        await Should.ThrowAsync<InvalidOperationException>(() => jobs.ReadAsync(id, CancellationToken.None));
    }

    [Test]
    public async Task Fail_WhenHeld_ShouldKeepTheErrorAndNotBeClaimedAgain()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var claim = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();

        (await jobs.FailAsync(id, claim.LeaseId, DrawErrorKind.Rendering, "page error", CancellationToken.None)).ShouldBeTrue();

        (await jobs.ReadAsync(id, CancellationToken.None)).ShouldBe(new DrawJobState(DrawState.Failed, null, null, DrawErrorKind.Rendering, "page error"));
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Finish_WhenTheHoldWasTakenOver_ShouldRefuse()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var lost = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        var taken = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();

        taken.Id.ShouldBe(id);
        taken.LeaseId.ShouldNotBe(lost.LeaseId);
        (await jobs.RenewAsync(id, lost.LeaseId, CancellationToken.None)).ShouldBeFalse();
        (await jobs.FinishAsync(id, lost.LeaseId, "draws/x", null, CancellationToken.None)).ShouldBeFalse();
        (await jobs.FailAsync(id, lost.LeaseId, DrawErrorKind.Rendering, "late", CancellationToken.None)).ShouldBeFalse();
        (await jobs.HandBackAsync(id, lost.LeaseId, true, CancellationToken.None)).ShouldBeFalse();
        (await jobs.FinishAsync(id, taken.LeaseId, "draws/y", null, CancellationToken.None)).ShouldBeTrue();
    }

    [Test]
    public async Task Renew_WhenHeld_ShouldKeepTheRowFromOthers()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var claim = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(MOST_OF_A_HOLD);

        (await jobs.RenewAsync(id, claim.LeaseId, CancellationToken.None)).ShouldBeTrue();
        await PassAsync(MOST_OF_A_HOLD);

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task HandBack_WhenOnShutdown_ShouldWaitAgainWithoutCountingTheAttempt()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var first = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();

        (await jobs.HandBackAsync(id, first.LeaseId, false, CancellationToken.None)).ShouldBeTrue();

        (await jobs.ReadAsync(id, CancellationToken.None)).State.ShouldBe(DrawState.Waiting);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull().HandedBack.ShouldBeFalse();
        // Both attempts are still there: the one handed back was taken off.
        await PassAsync(PAST_A_HOLD);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull().Id.ShouldBe(id);
    }

    [Test]
    public async Task Claim_WhenAHandedBackRowHadWaitedLong_ShouldNotBeLastResortAtOnce()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        await PassAsync(PAST_A_HOLD);
        var claim = (await jobs.ClaimAsync(DrawLane.Other, true, CancellationToken.None)).ShouldNotBeNull();

        (await jobs.HandBackAsync(id, claim.LeaseId, true, CancellationToken.None)).ShouldBeTrue();

        (await jobs.ClaimAsync(DrawLane.Other, true, CancellationToken.None)).ShouldBeNull();
        await PassAsync(PAST_A_HOLD);
        (await jobs.ClaimAsync(DrawLane.Other, true, CancellationToken.None)).ShouldNotBeNull().HandedBack.ShouldBeTrue();
    }

    [Test]
    public async Task Claim_WhenTheSecondHoldRanOut_ShouldFailTheRowAsTimedOut()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        var second = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldBeNull();

        (await jobs.FinishAsync(id, second.LeaseId, "draws/x", null, CancellationToken.None)).ShouldBeFalse();
        (await jobs.ReadAsync(id, CancellationToken.None)).ErrorKind.ShouldBe(DrawErrorKind.TimedOut);
    }

    [Test]
    public async Task Read_WhenTheSecondHoldRanOut_ShouldSayTheRowFailed()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        var state = await jobs.ReadAsync(id, CancellationToken.None);

        state.State.ShouldBe(DrawState.Failed);
        state.ErrorKind.ShouldBe(DrawErrorKind.TimedOut);
    }

    [Test]
    public async Task Add_WhenTwentyWaitInThePreviewLane_ShouldBeBusy()
    {
        var jobs = await NewQueueAsync(TIMES);
        for (var slide = 1; slide <= 20; slide++)
        {
            await jobs.AddAsync(new DeckSlideWork("deck", slide, null), DEADLINE, CancellationToken.None);
        }

        await Should.ThrowAsync<DrawBusyException>(() => jobs.AddAsync(new DeckSlideWork("deck", 21, null), DEADLINE, CancellationToken.None));

        // The other lane has no limit, and a row being drawn no longer waits.
        await jobs.AddAsync(new CardWork(null), DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        (await jobs.AddAsync(new DeckSlideWork("deck", 21, null), DEADLINE, CancellationToken.None)).ShouldBePositive();
    }

    [Test]
    public async Task Cancel_WhenWaitingOrDrawing_ShouldNeverBeDrawnOrFinished()
    {
        var jobs = await NewQueueAsync(TIMES);
        var drawing = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var claim = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        var waiting = await jobs.AddAsync(new PdfWork("other"), DEADLINE, CancellationToken.None);

        await jobs.CancelAsync(drawing);
        await jobs.CancelAsync(waiting);

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldBeNull();
        (await jobs.RenewAsync(drawing, claim.LeaseId, CancellationToken.None)).ShouldBeFalse();
        (await jobs.FinishAsync(drawing, claim.LeaseId, "draws/x", null, CancellationToken.None)).ShouldBeFalse();
        (await jobs.ReadAsync(waiting, CancellationToken.None)).State.ShouldBe(DrawState.Cancelled);
    }

    [Test]
    public async Task Wait_WhenNothingChanges_ShouldReturnAfterAtMost()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);

        var wait = jobs.WaitForChangeAsync(id, null, TimeSpan.FromSeconds(1), CancellationToken.None);
        await PassAsync(PAST_A_HOLD);

        (await Task.WhenAny(wait, Task.Delay(TimeSpan.FromSeconds(10)))).ShouldBe(wait);
        await wait;
    }
}
