using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Presenting;

// SetCountdown, one command at a time and two at once (SW-614 C4).
[TestFixture]
[CancelAfter(60000)]
public class CountdownCommandTests : CountdownFixture
{
    [Test]
    public async Task SetCountdown_WhenStartOnAReadyOne_ShouldRunIt()
    {
        var (deck, keys, presenter) = await OnBreakAsync();
        Clock.Advance(TimeSpan.FromMinutes(1));

        var state = await presenter.SetCountdownAsync(deck, "start", keys[1]);
        Clock.Advance(TimeSpan.FromSeconds(10));

        Shown(state).ShouldBe((keys[1], "running", 4 * MINUTE));
        Shown(await StateAsync(deck)).ShouldBe((keys[1], "running", 4 * MINUTE - 10_000));
    }

    [Test]
    public async Task SetCountdown_WhenPauseThenStart_ShouldHoldTheTimeAndCarryOn()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        Clock.Advance(TimeSpan.FromSeconds(30));

        var paused = await presenter.SetCountdownAsync(deck, "pause", keys[1]);
        Clock.Advance(TimeSpan.FromMinutes(20));
        var resumed = await presenter.SetCountdownAsync(deck, "start", keys[1]);

        Shown(paused).ShouldBe((keys[1], "paused", 5 * MINUTE - 30_000));
        Countdown(paused)!.Value.TryGetProperty("clock", out _).ShouldBeFalse();
        Shown(resumed).ShouldBe((keys[1], "running", 5 * MINUTE - 30_000));
    }

    // left before the press, the command, then state, left and limit after it. The timer is five minutes.
    [TestCase(61_000, "add", "running", 121_000, 6 * MINUTE)]
    [TestCase(60_000, "add", "running", 120_000, 6 * MINUTE)]
    [TestCase(59_000, "add", "running", 119_000, 6 * MINUTE)]
    [TestCase(0, "add", "running", 60_000, 6 * MINUTE)]
    [TestCase(61_000, "subtract", "running", 1_000, 4 * MINUTE)]
    [TestCase(4 * MINUTE, "subtract", "running", 3 * MINUTE, 4 * MINUTE)]
    public async Task SetCountdown_WhenAMinuteIsAddedOrTakenWhileRunning_ShouldMoveTheTimeAndTheLimit(
        long left, string command, string expectedState, long expectedLeft, long expectedLimit)
    {
        var (deck, keys, presenter) = await OnLabAsync();
        Clock.Advance(TimeSpan.FromMilliseconds(5 * MINUTE - left));

        var state = await presenter.SetCountdownAsync(deck, command, keys[1]);

        Shown(state).ShouldBe((keys[1], expectedState, expectedLeft));
        Limit(state).ShouldBe(expectedLimit);
    }

    [TestCase("add", 5 * MINUTE)]
    [TestCase("subtract", 3 * MINUTE)]
    public async Task SetCountdown_WhenAMinuteIsAddedOrTakenBeforeStart_ShouldChangeTheFullTime(string command, long expected)
    {
        var (deck, keys, presenter) = await OnBreakAsync();

        var state = await presenter.SetCountdownAsync(deck, command, keys[1]);

        Shown(state).ShouldBe((keys[1], "ready", expected));
        (Limit(state), Countdown(state)!.Value.GetProperty("setMs").GetInt64()).ShouldBe((expected, 4 * MINUTE));
    }

    [Test]
    public async Task SetCountdown_WhenAMinuteIsAddedWhilePaused_ShouldStayPaused()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        await presenter.SetCountdownAsync(deck, "pause", keys[1]);

        var state = await presenter.SetCountdownAsync(deck, "add", keys[1]);

        Shown(state).ShouldBe((keys[1], "paused", 6 * MINUTE));
        Limit(state).ShouldBe(6 * MINUTE);
    }

    [Test]
    public async Task SetCountdown_WhenAddWouldPassNineHours_ShouldChangeNothing()
    {
        var (deck, keys, presenter) = await OnBreakAsync();
        JsonElement state = default;
        for (var i = 0; i < 9 * 60 - 4; i++)
        {
            state = await presenter.SetCountdownAsync(deck, "add", keys[1]);
        }

        Shown(state).ShouldBe((keys[1], "ready", 9 * 60 * MINUTE));
        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, "add", keys[1]))).ShouldBe(NoChange);
    }

    [Test]
    public async Task SetCountdown_WhenReset_ShouldBeReadyAtFullLength()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        await presenter.SetCountdownAsync(deck, "add", keys[1]);
        Clock.Advance(TimeSpan.FromMinutes(1));

        var state = await presenter.SetCountdownAsync(deck, "reset", keys[1]);

        Shown(state).ShouldBe((keys[1], "ready", 5 * MINUTE));
        Limit(state).ShouldBe(5 * MINUTE);
    }

    [Test]
    public async Task SetCountdown_WhenCleared_ShouldEndItAndStartMakesItAgain()
    {
        var (deck, keys, presenter) = await OnLabAsync();

        var cleared = await presenter.SetCountdownAsync(deck, "clear", keys[1]);
        var started = await presenter.SetCountdownAsync(deck, "start", keys[1]);

        Shown(cleared).ShouldBeNull();
        Shown(started).ShouldBe((keys[1], "running", 5 * MINUTE));
    }

    [TestCase("add", "ready", 6 * MINUTE)]
    [TestCase("subtract", "ready", 4 * MINUTE)]
    [TestCase("reset", "ready", 5 * MINUTE)]
    public async Task SetCountdown_WhenTheSlideOnScreenHasNoCountdownYet_ShouldMakeAReadyOneFirst(string command, string expectedState, long expected)
    {
        var (deck, keys, presenter) = await OnLabAsync();
        await presenter.SetCountdownAsync(deck, "clear", keys[1]);

        var state = await presenter.SetCountdownAsync(deck, command, keys[1]);

        Shown(state).ShouldBe((keys[1], expectedState, expected));
    }

    [Test]
    public async Task SetCountdown_WhenReplace_ShouldEndTheOtherSlidesAndStartThisOne()
    {
        var (deck, keys, presenter) = await OnLabWithBreakShowingAsync();

        var state = await presenter.SetCountdownAsync(deck, "replace", keys[2]);

        Shown(state).ShouldBe((keys[2], "running", 4 * MINUTE));
    }

    [Test]
    public async Task SetCountdown_WhenATimerIsAddedToTheSlideOnScreenWhileAnotherIsReady_ShouldStartIt()
    {
        var (deck, keys, presenter) = await OnBreakAsync();
        await presenter.UpdateAsync(deck, 3, 0);
        await StoreTimerAsync(deck, 3, LAB);

        var state = await presenter.SetCountdownAsync(deck, "start", keys[2]);

        Shown(state).ShouldBe((keys[2], "running", 5 * MINUTE));
    }

    // Every button with nothing to do, against a running five-minute countdown on the slide showing.
    [TestCase("start")]
    [TestCase("replace")]
    public async Task SetCountdown_WhenTheCommandHasNothingToDo_ShouldChangeNothing(string command)
    {
        var (deck, keys, presenter) = await OnLabAsync();

        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, command, keys[1]))).ShouldBe(NoChange);
    }

    [TestCase("pause")]
    [TestCase("subtract")]
    [TestCase("start")]
    public async Task SetCountdown_WhenTheTimeHasRunOut_ShouldChangeNothing(string command)
    {
        var (deck, keys, presenter) = await OnLabAsync();
        Clock.Advance(TimeSpan.FromMinutes(6));

        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, command, keys[1]))).ShouldBe(NoChange);
    }

    [TestCase(60_000)]
    [TestCase(59_000)]
    public async Task SetCountdown_WhenSubtractWithAMinuteOrLessLeft_ShouldChangeNothing(long left)
    {
        var (deck, keys, presenter) = await OnLabAsync();
        Clock.Advance(TimeSpan.FromMilliseconds(5 * MINUTE - left));

        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, "subtract", keys[1]))).ShouldBe(NoChange);
    }

    [TestCase("pause")]
    [TestCase("reset")]
    public async Task SetCountdown_WhenAReadyOneHasNothingToDo_ShouldChangeNothing(string command)
    {
        var (deck, keys, presenter) = await OnBreakAsync();

        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, command, keys[1]))).ShouldBe(NoChange);
    }

    [TestCase("pause")]
    [TestCase("clear")]
    [TestCase("replace")]
    public async Task SetCountdown_WhenThereIsNoCountdown_ShouldChangeNothing(string command)
    {
        var (deck, keys, presenter) = await OnLabAsync();
        await presenter.SetCountdownAsync(deck, "clear", keys[1]);

        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, command, keys[1]))).ShouldBe(NoChange);
    }

    // The countdown is slide 2's, running; slide 3 shows. A key that is neither's is a stale button.
    [TestCase("start", 0)]
    [TestCase("pause", 0)]
    [TestCase("add", 0)]
    [TestCase("subtract", 0)]
    [TestCase("reset", 0)]
    [TestCase("clear", 0)]
    [TestCase("replace", 0)]
    [TestCase("start", 2)]
    [TestCase("add", 2)]
    [TestCase("subtract", 2)]
    [TestCase("reset", 2)]
    [TestCase("pause", 2)]
    [TestCase("clear", 2)]
    public async Task SetCountdown_WhenKeyIsAnotherSlides_ShouldChangeNothing(string command, int slide)
    {
        var (deck, keys, presenter) = await OnLabWithBreakShowingAsync();

        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, command, keys[slide]))).ShouldBe(NoChange);
    }

    [Test]
    public async Task SetCountdown_WhenKeyIsASlideNotShowing_ShouldChangeNothing()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        await presenter.SetCountdownAsync(deck, "clear", keys[1]);
        await presenter.UpdateAsync(deck, 1, 0);

        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, "start", keys[1]))).ShouldBe(NoChange);
    }

    [Test]
    public async Task SetCountdown_WhenAccepted_ShouldReachTheOtherWindowsAndTheObservers()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        var screen = await ConnectAsync();
        var joined = (await screen.JoinAsync(deck, "k-screen", "audience")).GetProperty("state");

        var state = await presenter.SetCountdownAsync(deck, "pause", keys[1]);
        var received = await NextAtLeastAsync(screen, Seq(state));

        Seq(state).ShouldBe(Seq(joined) + 1);
        Shown(received).ShouldBe((keys[1], "paused", 5 * MINUTE));
        Told(deck)[^1].Seq.ShouldBe(Seq(state));
    }

    [Test]
    public async Task SetCountdown_WhenNotJoinedOrNotInControl_ShouldBeRefused()
    {
        var (deck, keys, _) = await OnLabAsync();
        var stranger = await ConnectAsync();
        var holder = await ConnectAsync();
        var other = await ConnectAsync();
        await holder.JoinAsync(deck, "k-holder", "phone");
        await other.JoinAsync(deck, "k-other", "phone");

        var notJoined = await Should.ThrowAsync<HubException>(() => stranger.SetCountdownAsync(deck, "pause", keys[1]));
        var notInControl = await Should.ThrowAsync<HubException>(() => other.SetCountdownAsync(deck, "pause", keys[1]));

        notJoined.Message.ShouldContain(DeckHub.NOT_PRESENTING);
        notInControl.Message.ShouldContain(DeckHub.NOT_IN_CONTROL);
        Shown(await StateAsync(deck))!.Value.State.ShouldBe("running");
    }

    [Test]
    public async Task SetCountdown_WhenTheStoreRefusesTheWrite_ShouldChangeAndSendNothing()
    {
        var (deck, keys, presenter) = await OnLabAsync();

        var change = await ChangeAsync(deck, presenter, async () =>
        {
            Store.RefuseStateWrites();
            var failure = await Should.ThrowAsync<HubException>(() => presenter.SetCountdownAsync(deck, "pause", keys[1]));
            Store.RefuseStateWrites(false);
            failure.Message.ShouldContain("live_unavailable");
        });

        change.ShouldBe(NoChange);
    }

    [Test]
    public async Task SetCountdown_WhenTwoDevicesPressPauseAtOnce_ShouldPauseItOnce()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        var second = await ConnectAsync();
        await second.JoinAsync(deck, "k-second");
        var before = Seq(await StateAsync(deck));

        await Task.WhenAll(presenter.SetCountdownAsync(deck, "pause", keys[1]), second.SetCountdownAsync(deck, "pause", keys[1]));

        var after = await StateAsync(deck);
        Seq(after).ShouldBe(before + 1);
        Shown(after).ShouldBe((keys[1], "paused", 5 * MINUTE));
    }

    [Test]
    public async Task SetCountdown_WhenReplaceIsPressedTwiceAtOnce_ShouldRestartOnce()
    {
        var (deck, keys, presenter) = await OnLabWithBreakShowingAsync();
        var second = await ConnectAsync();
        await second.JoinAsync(deck, "k-second");
        var before = Seq(await StateAsync(deck));

        await Task.WhenAll(presenter.SetCountdownAsync(deck, "replace", keys[2]), second.SetCountdownAsync(deck, "replace", keys[2]));

        var after = await StateAsync(deck);
        Seq(after).ShouldBe(before + 1);
        Shown(after).ShouldBe((keys[2], "running", 4 * MINUTE));
    }

    [Test]
    public async Task SetCountdown_WhenReplaceComesAfterTheDeviceThatPressedItFirst_ShouldNotRestartIt()
    {
        var (deck, keys, presenter) = await OnLabWithBreakShowingAsync();
        await presenter.SetCountdownAsync(deck, "replace", keys[2]);
        Clock.Advance(TimeSpan.FromSeconds(2));

        (await ChangeAsync(deck, presenter, () => presenter.SetCountdownAsync(deck, "replace", keys[2]))).ShouldBe(NoChange);
    }

    [Test]
    public async Task SetCountdown_WhenAMoveAndReplaceComeTogether_ShouldLeaveOneCountdownOnASlideWithATimer()
    {
        var (deck, keys, presenter) = await OnLabWithBreakShowingAsync();
        var second = await ConnectAsync();
        await second.JoinAsync(deck, "k-second");

        await Task.WhenAll(presenter.UpdateAsync(deck, 1, 0), second.SetCountdownAsync(deck, "replace", keys[2]));

        var shown = Shown(await StateAsync(deck))!.Value;
        shown.Key.ShouldBeOneOf(keys[1], keys[2]);
        shown.State.ShouldBe("running");
    }

    [Test]
    public async Task SetCountdown_WhenPressedAfterTheTimeRanOut_ShouldAddAMinuteToIt()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        Clock.Advance(TimeSpan.FromMinutes(9));

        var up = await StateAsync(deck);
        var added = await presenter.SetCountdownAsync(deck, "add", keys[1]);

        Shown(up).ShouldBe((keys[1], "running", 0L));
        Shown(added).ShouldBe((keys[1], "running", MINUTE));
    }

    [Test]
    public async Task SetCountdown_WhenTheWallClockStepsBackOnThePodThatStartedIt_ShouldCountOnlyTheTimeThatPassed()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        Clock.Advance(TimeSpan.FromSeconds(10));
        Wall.StepWall(TimeSpan.FromMinutes(-1));

        var state = await presenter.SetCountdownAsync(deck, "pause", keys[1]);

        Shown(state).ShouldBe((keys[1], "paused", 5 * MINUTE - 10_000));
    }

    [Test]
    public async Task SetCountdown_WhenTheTalkTimerRuns_ShouldLeaveItAlone()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        Clock.Advance(TimeSpan.FromSeconds(30));
        var talk = (await presenter.SetCountdownAsync(deck, "pause", keys[1])).GetProperty("timer").GetRawText();

        await presenter.SetCountdownAsync(deck, "reset", keys[1]);
        var cleared = await presenter.SetCountdownAsync(deck, "clear", keys[1]);

        cleared.GetProperty("timer").GetRawText().ShouldBe(talk);
    }

    [TestCase("pause")]
    [TestCase("reset")]
    public async Task SetTimer_WhenACountdownRuns_ShouldLeaveItAlone(string command)
    {
        var (deck, keys, presenter) = await OnLabAsync();
        Clock.Advance(TimeSpan.FromSeconds(30));

        var state = await presenter.SetTimerAsync(deck, command);

        Shown(state).ShouldBe((keys[1], "running", 5 * MINUTE - 30_000));
    }

    // The five-minute countdown of slide 2 running, with slide 2 on screen.
    private async Task<(string Deck, string[] Keys, PresentationStates Presenter)> OnLabAsync()
    {
        var (deck, keys) = await DeckAsync(second: LAB, third: BREAK);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        return (deck, keys, presenter);
    }

    // The four-minute manual countdown of slide 2 ready, with slide 2 on screen; slide 3 has no timer.
    private async Task<(string Deck, string[] Keys, PresentationStates Presenter)> OnBreakAsync()
    {
        var (deck, keys) = await DeckAsync(second: BREAK);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        return (deck, keys, presenter);
    }

    // Slide 2's countdown running, with slide 3 and its own manual timer on screen.
    private async Task<(string Deck, string[] Keys, PresentationStates Presenter)> OnLabWithBreakShowingAsync()
    {
        var (deck, keys, presenter) = await OnLabAsync();
        await presenter.UpdateAsync(deck, 3, 0);
        return (deck, keys, presenter);
    }
}
