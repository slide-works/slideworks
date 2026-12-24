using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue;

// What every IDrawJobs does. A subclass gives an empty queue with the times asked for, and lets time pass on the clock
// that queue reads. That clock may be a real one: a test can't count on it standing still between two calls.
public abstract class DrawJobsContract
{
    private static readonly DrawTimes TIMES = DrawTimes.DEFAULT with { Hold = TimeSpan.FromSeconds(2), LastResort = TimeSpan.FromSeconds(2) };
    // Within a hold, but two of them are longer than one.
    private static readonly TimeSpan MOST_OF_A_HOLD = TimeSpan.FromSeconds(1.1);
    private static readonly TimeSpan PAST_A_HOLD = TimeSpan.FromSeconds(2.2);
    private static readonly TimeSpan DEADLINE = TimeSpan.FromMinutes(1);
    // Long enough to fill the queue and claim in, and over after PAST_A_HOLD.
    private static readonly TimeSpan SHORT_DEADLINE = TimeSpan.FromSeconds(2);
    // Not over when the second hold is claimed, and over when that hold has run out too.
    private static readonly TimeSpan DEADLINE_IN_THE_SECOND_HOLD = TimeSpan.FromSeconds(3.5);

    private const string PRIVATE_TEXT = "quarterly-figures";
    private static readonly PictureWork PRIVATE_WORK =
        new(Guid.Empty, $"{{\"title\":\"{PRIVATE_TEXT}\"}}", null, null, "{}", [$"{PRIVATE_TEXT}.png"]);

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
    public async Task Claim_WhenAnOlderRowWasHandedBack_ShouldTakeItBeforeANewerOne()
    {
        var jobs = await NewQueueAsync(TIMES);
        var older = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var claim = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await jobs.AddAsync(new PdfWork("other"), DEADLINE, CancellationToken.None);

        (await jobs.HandBackAsync(older, claim.LeaseId, false, CancellationToken.None)).ShouldBeTrue();

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull().Id.ShouldBe(older);
    }

    [Test]
    public async Task Claim_WhenAnOlderRowLostItsHold_ShouldTakeItBeforeANewerOne()
    {
        var jobs = await NewQueueAsync(TIMES);
        var older = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await jobs.AddAsync(new PdfWork("other"), DEADLINE, CancellationToken.None);
        await PassAsync(PAST_A_HOLD);

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull().Id.ShouldBe(older);
    }

    [Test]
    public async Task Claim_WhenAWaitingRowIsPastItsDeadline_ShouldPassItOver()
    {
        var jobs = await NewQueueAsync(TIMES);
        var late = await jobs.AddAsync(new PdfWork("deck"), SHORT_DEADLINE, CancellationToken.None);
        var inTime = await jobs.AddAsync(new PdfWork("other"), DEADLINE, CancellationToken.None);
        await PassAsync(PAST_A_HOLD);

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull().Id.ShouldBe(inTime);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldBeNull();
        (await jobs.ReadAsync(late, CancellationToken.None)).State.ShouldBe(DrawState.Waiting);
    }

    [Test]
    public async Task Claim_WhenALostHoldIsPastItsDeadline_ShouldPassItOver()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), SHORT_DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldBeNull();
        (await jobs.ReadAsync(id, CancellationToken.None)).State.ShouldBe(DrawState.Drawing);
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
    public async Task Finish_WhenTheHoldRanOutAndNobodyTookIt_ShouldKeepTheResult()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        var last = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        // Even the last attempt's hold: nobody has claimed or read the row since, so it isn't marked failed.
        await PassAsync(PAST_A_HOLD);

        (await jobs.FinishAsync(id, last.LeaseId, "draws/x", null, CancellationToken.None)).ShouldBeTrue();

        (await jobs.ReadAsync(id, CancellationToken.None)).ShouldBe(new DrawJobState(DrawState.Done, "draws/x", null, null, null));
    }

    [Test]
    public async Task Renew_WhenTheHoldRanOutAndNobodyTookIt_ShouldHoldTheRowAgain()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var claim = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        (await jobs.RenewAsync(id, claim.LeaseId, CancellationToken.None)).ShouldBeTrue();

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldBeNull();
        await PassAsync(PAST_A_HOLD);
        (await jobs.HandBackAsync(id, claim.LeaseId, false, CancellationToken.None)).ShouldBeTrue();
        var again = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        (await jobs.FailAsync(id, again.LeaseId, DrawErrorKind.Rendering, "page error", CancellationToken.None)).ShouldBeTrue();
    }

    [Test]
    public async Task Read_WhenTheFirstHoldRanOut_ShouldStillBeDrawingAndClaimable()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        (await jobs.ReadAsync(id, CancellationToken.None)).State.ShouldBe(DrawState.Drawing);

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull().Id.ShouldBe(id);
    }

    [Test]
    public async Task HandBack_WhenOnShutdownAfterABrowserFailure_ShouldStayHandedBack()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var first = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        (await jobs.HandBackAsync(id, first.LeaseId, true, CancellationToken.None)).ShouldBeTrue();
        var second = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();

        (await jobs.HandBackAsync(id, second.LeaseId, false, CancellationToken.None)).ShouldBeTrue();

        (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull().HandedBack.ShouldBeTrue();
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
        var id = await jobs.AddAsync(PRIVATE_WORK, DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        var second = (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldBeNull();

        (await jobs.FinishAsync(id, second.LeaseId, "draws/x", null, CancellationToken.None)).ShouldBeFalse();
        ShouldBeTimedOut(await jobs.ReadAsync(id, CancellationToken.None));
    }

    [Test]
    public async Task Read_WhenTheSecondHoldRanOut_ShouldSayTheRowFailed()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(PRIVATE_WORK, DEADLINE, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        var state = await jobs.ReadAsync(id, CancellationToken.None);

        ShouldBeTimedOut(state);
    }

    [Test]
    public async Task Read_WhenASpentRowIsPastItsDeadline_ShouldSayItFailed()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(PRIVATE_WORK, DEADLINE_IN_THE_SECOND_HOLD, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        var state = await jobs.ReadAsync(id, CancellationToken.None);

        ShouldBeTimedOut(state);
    }

    [Test]
    public async Task Claim_WhenASpentRowIsPastItsDeadline_ShouldLeaveItAlone()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(PRIVATE_WORK, DEADLINE_IN_THE_SECOND_HOLD, CancellationToken.None);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);
        var second = (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldNotBeNull();
        await PassAsync(PAST_A_HOLD);

        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldBeNull();

        (await jobs.FinishAsync(id, second.LeaseId, "draws/x", null, CancellationToken.None)).ShouldBeTrue();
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
    public async Task Add_WhenTheTwentyWaitingArePastTheirDeadline_ShouldTakeAnother()
    {
        var jobs = await NewQueueAsync(TIMES);
        for (var slide = 1; slide <= 20; slide++)
        {
            await jobs.AddAsync(new DeckSlideWork("deck", slide, null), SHORT_DEADLINE, CancellationToken.None);
        }
        await Should.ThrowAsync<DrawBusyException>(() => jobs.AddAsync(new DeckSlideWork("deck", 21, null), DEADLINE, CancellationToken.None));
        await PassAsync(PAST_A_HOLD);

        (await jobs.AddAsync(new DeckSlideWork("deck", 21, null), DEADLINE, CancellationToken.None)).ShouldBePositive();
    }

    [Test]
    public async Task Cancel_WhenDoneOrFailed_ShouldLeaveTheRow()
    {
        var jobs = await NewQueueAsync(TIMES);
        var done = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var failed = await jobs.AddAsync(new PdfWork("other"), DEADLINE, CancellationToken.None);
        var first = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        var second = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        (await jobs.FinishAsync(done, first.LeaseId, "draws/x", "{}", CancellationToken.None)).ShouldBeTrue();
        (await jobs.FailAsync(failed, second.LeaseId, DrawErrorKind.Rendering, "page error", CancellationToken.None)).ShouldBeTrue();

        await jobs.CancelAsync(done);
        await jobs.CancelAsync(failed);

        (await jobs.ReadAsync(done, CancellationToken.None)).ShouldBe(new DrawJobState(DrawState.Done, "draws/x", "{}", null, null));
        (await jobs.ReadAsync(failed, CancellationToken.None)).ShouldBe(new DrawJobState(DrawState.Failed, null, null, DrawErrorKind.Rendering, "page error"));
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

        (await ReturnsAsync(wait)).ShouldBeTrue();
    }

    [Test]
    public async Task Wait_WhenARowWasAddedAfterAnEmptyClaim_ShouldReturnThoughNoTimeIsPassed()
    {
        var jobs = await NewQueueAsync(TIMES);
        (await jobs.ClaimAsync(DrawLane.Preview, false, CancellationToken.None)).ShouldBeNull();
        await jobs.AddAsync(new DeckSlideWork("deck", 1, null), DEADLINE, CancellationToken.None);

        (await ReturnsAsync(jobs.WaitForChangeAsync(null, DrawLane.Preview, TimeSpan.FromSeconds(1), CancellationToken.None))).ShouldBeTrue();
    }

    [Test]
    public async Task Wait_WhenTheRowFinishedAfterItWasRead_ShouldReturnThoughNoTimeIsPassed()
    {
        var jobs = await NewQueueAsync(TIMES);
        var id = await jobs.AddAsync(new PdfWork("deck"), DEADLINE, CancellationToken.None);
        var claim = (await jobs.ClaimAsync(DrawLane.Other, false, CancellationToken.None)).ShouldNotBeNull();
        (await jobs.ReadAsync(id, CancellationToken.None)).State.ShouldBe(DrawState.Drawing);
        (await jobs.FinishAsync(id, claim.LeaseId, "draws/x", null, CancellationToken.None)).ShouldBeTrue();

        (await ReturnsAsync(jobs.WaitForChangeAsync(id, null, TimeSpan.FromSeconds(1), CancellationToken.None))).ShouldBeTrue();
    }

    // False when it is still waiting after ten real seconds.
    private static async Task<bool> ReturnsAsync(Task wait)
    {
        if (await Task.WhenAny(wait, Task.Delay(TimeSpan.FromSeconds(10))) != wait)
        {
            return false;
        }
        await wait;
        return true;
    }

    // The error reaches the agent and the logs, so it may say nothing of what was being drawn.
    private static void ShouldBeTimedOut(DrawJobState state)
    {
        state.State.ShouldBe(DrawState.Failed);
        state.ErrorKind.ShouldBe(DrawErrorKind.TimedOut);
        state.Error.ShouldNotBeNullOrWhiteSpace();
        state.Error.ShouldNotContain(PRIVATE_TEXT);
    }
}
