using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Presenting;

// What moves do to a wheel (SW-623 C4): coming to it, Next, Back, the player's opening move and a resume.
[TestFixture]
[CancelAfter(60000)]
public class WheelMoveTests : WheelFixture
{
    [Test]
    public async Task Update_WhenComingToAWheel_ShouldShowItUnspunAtStepZero()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);

        var state = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(state), Wheel(state).GetProperty("key").GetString()).ShouldBe((0, key));
        (Wheel(state).GetProperty("total").GetInt32(), Wheel(state).GetProperty("canSpin").GetBoolean(), Spinning(state), Last(state))
            .ShouldBe((4, true, false, null));
    }

    [Test]
    public async Task Update_WhenNextIsPressedOnAnUnspunWheel_ShouldSpinOnce()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var now = Wall.GetUtcNow().ToUnixTimeMilliseconds();

        var spun = await SpinAsync(presenter, deck, pick: 1);
        // The same position again, as a second press before the first is answered sends it.
        var again = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(spun), Last(spun), SpinId(spun)).ShouldBe((1, "Noor", now));
        var spin = Wheel(spun).GetProperty("spin");
        var clock = spin.GetProperty("clock");
        (clock.GetProperty("closesAt").GetInt64() - clock.GetProperty("now").GetInt64(), spin.GetProperty("land").GetDouble())
            .ShouldBe((5000L, 0.2));
        (Step(again), Last(again), SpinId(again)).ShouldBe((1, "Noor", now));
        Before(again).ShouldBeEmpty();
    }

    [Test]
    public async Task Update_WhenTwoDevicesPressNextTogether_ShouldSpinOnce()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var other = await ConnectAsync();
        await other.JoinAsync(deck, "k-other");
        await presenter.UpdateAsync(deck, WHEEL, 0);
        // Two picks, so that a second spin would show as one and not as a failed draw.
        Draw.Queue(1, 2);
        var held = await HoldLockAsync(deck);
        var asked = LockAskedAsync(deck, 2);

        var first = presenter.UpdateAsync(deck, WHEEL, 1);
        var second = other.UpdateAsync(deck, WHEEL, 1);
        await asked;
        await held.DisposeAsync();
        var states = await Task.WhenAll(first, second);

        // Either may have got there first: both see the one spin.
        states.Select(Last).ShouldBe(["Noor", "Noor"]);
        SpinId(states[1]).ShouldBe(SpinId(states[0]));
        Before(states[1]).ShouldBeEmpty();
        Before(states[0]).ShouldBeEmpty();
    }

    [Test]
    public async Task Update_WhenComingBackToASpunWheel_ShouldShowItsResult()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await SpinAsync(presenter, deck, pick: 1);
        Land();

        await presenter.UpdateAsync(deck, 3, 0);
        var fromAfter = await presenter.UpdateAsync(deck, WHEEL, 1);
        await presenter.UpdateAsync(deck, 1, 0);
        var fromBefore = await presenter.UpdateAsync(deck, WHEEL, 0);

        (Step(fromAfter), Last(fromAfter), Spinning(fromAfter)).ShouldBe((1, "Noor", false));
        (Step(fromBefore), Last(fromBefore), Spinning(fromBefore)).ShouldBe((1, "Noor", false));
    }

    [Test]
    public async Task Update_WhenNextIsPressedDuringASpin_ShouldMoveOnAndKeepTheResult()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var spun = await SpinAsync(presenter, deck, pick: 1);
        Clock.Advance(TimeSpan.FromSeconds(2));

        var moved = await presenter.UpdateAsync(deck, 3, 0);
        var back = await presenter.UpdateAsync(deck, WHEEL, 1);

        (moved.GetProperty("slide").GetInt32(), HasWheel(moved)).ShouldBe((3, false));
        (Step(back), Last(back), SpinId(back)).ShouldBe((1, "Noor", SpinId(spun)));
    }

    [Test]
    public async Task Update_WhenBackThenNextOnASpunWheel_ShouldKeepTheResultAndNotSpin()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await SpinAsync(presenter, deck, pick: 1);
        Land();

        var back = await presenter.UpdateAsync(deck, WHEEL, 0);
        var next = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(back), Last(back)).ShouldBe((0, "Noor"));
        (Step(next), Last(next), Spinning(next)).ShouldBe((1, "Noor", false));
    }

    [TestCase(0)]
    [TestCase(1)]
    public async Task Update_WhenTheOpeningMoveLandsOnASpunWheel_ShouldNotSpin(int sentStep)
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await SpinAsync(presenter, deck, pick: 1);
        Land();

        var opened = await OpenWheelAsync(presenter, deck, sentStep);

        (Step(opened), Last(opened), Spinning(opened)).ShouldBe((1, "Noor", false));
    }

    [Test]
    public async Task Update_WhenTheOpeningMoveIsOntoTheWheelTheRoomIsOn_ShouldLeaveTheStep()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, WHEEL, 0);
        Clock.Advance(TimeSpan.FromSeconds(2));
        await presenter.UpdateAsync(deck, WHEEL, 0, black: true);
        Draw.Queue(1);

        var opened = await OpenWheelAsync(presenter, deck, 1);

        (Step(opened), Last(opened), Spinning(opened)).ShouldBe((0, null, false));
        // The pick is still there for the next press.
        var next = await presenter.UpdateAsync(deck, WHEEL, 1);
        (Step(next), Last(next)).ShouldBe((1, "Noor"));
    }

    [Test]
    public async Task Update_WhenTheOpeningMoveComesFromAnotherSlide_ShouldNotSpin()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);

        var opened = await OpenWheelAsync(presenter, deck, 1);

        (Step(opened), Last(opened), Spinning(opened)).ShouldBe((0, null, false));
    }

    [Test]
    public async Task Update_WhenBlackGoesOnAndOff_ShouldNotSpin()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var spun = await SpinAsync(presenter, deck, pick: 1);

        var black = await presenter.UpdateAsync(deck, WHEEL, 1, black: true);
        var shown = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(black), SpinId(black)).ShouldBe((1, SpinId(spun)));
        (Step(shown), SpinId(shown)).ShouldBe((1, SpinId(spun)));
    }

    // Step 1 with no last pick and enough to spin for: only the step it was at before keeps black from spinning.
    [Test]
    public async Task Update_WhenBlackGoesOnAndOffAfterAStepWithNoSpin_ShouldNotSpin()
    {
        var (deck, key) = await WheelDeckAsync(["Ben", "Noor"]);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, WHEEL, 0);
        await presenter.SetWheelAsync(deck, Command("takeOff", key, 0));
        await presenter.UpdateAsync(deck, WHEEL, 1);
        var back = await presenter.SetWheelAsync(deck, Command("putBack", key, 0));
        Draw.Queue(0);

        var black = await presenter.UpdateAsync(deck, WHEEL, 1, black: true);
        var shown = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(back), Wheel(back).GetProperty("canSpin").GetBoolean()).ShouldBe((1, true));
        (Step(black), Last(black), Spinning(black)).ShouldBe((1, null, false));
        (Step(shown), Last(shown), Spinning(shown)).ShouldBe((1, null, false));
    }

    // A server from before wheels writes a state with neither of its wheel members.
    [Test]
    public async Task Update_WhenTheStoredStateHasNoWheelMembers_ShouldComeToTheWheelAndSpin()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 3, 0);
        var stored = (await Store.GetAsync<JsonElement>(LiveKeys.Present(deck)))!;
        var old = JsonNode.Parse(stored.Value.GetRawText())!.AsObject();
        old.Remove("wheels").ShouldBeTrue();
        old.Remove("wheelOnScreen").ShouldBeTrue();
        (await Store.CompareAndSetAsync(LiveKeys.Present(deck), stored.Version, JsonSerializer.SerializeToElement(old), LiveKeys.AreaTtl))
            .ShouldBeTrue();

        var arrived = await presenter.UpdateAsync(deck, WHEEL, 0);
        Draw.Queue(1);
        var next = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(arrived), Wheel(arrived).GetProperty("key").GetString(), Spinning(arrived)).ShouldBe((0, key, false));
        (Step(next), Last(next), Spinning(next)).ShouldBe((1, "Noor", true));
    }

    [Test]
    public async Task Join_WhenSlideOneIsAWheel_ShouldHaveItFromTheStart()
    {
        var (deck, _) = await DeckAsync();
        var key = await StoreWheelAsync(deck, 1, Four);
        var presenter = await ConnectAsync();

        var joined = (await presenter.JoinAsync(deck, "k-presenter")).GetProperty("state");
        Draw.Queue(0);
        var next = await presenter.UpdateAsync(deck, 1, 1);

        (Step(joined), Wheel(joined).GetProperty("key").GetString(), Spinning(joined)).ShouldBe((0, key, false));
        (Step(next), Last(next)).ShouldBe((1, "Ben"));
    }

    [Test]
    public async Task Join_WhenResumedOnAWheelAtStepOne_ShouldBeAtStepZeroAndNotSpin()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await ConnectAsync();
        var resume = new { slide = WHEEL, step = 1, black = false, skipDeepDives = false, timer = new { state = "notStarted", elapsedMs = 0L } };

        var state = (await presenter.JoinAsync(deck, "k-presenter", resume: resume)).GetProperty("state");

        (Step(state), Wheel(state).GetProperty("key").GetString(), Spinning(state), Last(state)).ShouldBe((0, key, false, null));
    }

    [Test]
    public async Task Update_WhenTheEnteringMoveIsSentAgain_ShouldChangeNothing()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        // Back onto the wheel from slide 3 sends the last step.
        await presenter.UpdateAsync(deck, 3, 0);
        await presenter.UpdateAsync(deck, WHEEL, 1);

        var again = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(again), Last(again), Spinning(again)).ShouldBe((0, null, false));
    }

    [Test]
    public async Task Update_WhenNobodyIsLeftToDraw_ShouldTakeTheStepThenMoveOn()
    {
        var (deck, key) = await WheelDeckAsync(["Ben", "Noor"]);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, WHEEL, 0);
        await presenter.SetWheelAsync(deck, Command("takeOff", key, 0));

        var stepped = await presenter.UpdateAsync(deck, WHEEL, 1);
        var on = await presenter.UpdateAsync(deck, 3, 0);

        (Step(stepped), Last(stepped), Spinning(stepped)).ShouldBe((1, null, false));
        on.GetProperty("slide").GetInt32().ShouldBe(3);
    }

    [Test]
    public async Task Update_WhenTheStoreRefusesTheWrite_ShouldKeepNoPickAndSpinOnceNextTime()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var arrived = await presenter.UpdateAsync(deck, WHEEL, 0);
        await NextAtLeastAsync(presenter, Seq(arrived));
        Told(deck);
        Draw.Queue(1, 1);
        Store.RefuseStateWrites();

        await Should.ThrowAsync<HubException>(() => presenter.UpdateAsync(deck, WHEEL, 1));
        var refused = await StateAsync(deck);
        var told = Told(deck).Count;
        Store.RefuseStateWrites(false);
        var next = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Seq(refused), Step(refused), Last(refused), told).ShouldBe((Seq(arrived), 0, null, 0));
        (Seq(next), Last(next), Spinning(next)).ShouldBe((Seq(arrived) + 1, "Noor", true));
        Before(next).ShouldBeEmpty();
        Seq(await presenter.NextAsync()).ShouldBe(Seq(next));
    }

    [Test]
    public async Task Update_WhenThePickedEntryWasEditedAway_ShouldLandAtStepZeroAndSpinOnNext()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await SpinAsync(presenter, deck, pick: 1);
        await presenter.UpdateAsync(deck, 3, 0);
        // Still inside the spin's five seconds.
        await StoreWheelAsync(deck, WHEEL, ["Ben", "Ploy", "Mateo"]);

        var back = await presenter.UpdateAsync(deck, WHEEL, 1);
        Draw.Queue(2);
        Clock.Advance(TimeSpan.FromSeconds(2));
        var next = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(back), Last(back), Spinning(back)).ShouldBe((0, null, false));
        (Step(next), Last(next), Spinning(next)).ShouldBe((1, "Mateo", true));
    }

    [Test]
    public async Task Update_WhenTheEntriesWereEdited_ShouldStoreThemMatchedOnArrival()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, WHEEL, 0);
        await presenter.SetWheelAsync(deck, Command("takeOff", key, 3));
        await presenter.UpdateAsync(deck, 3, 0);
        await StoreWheelAsync(deck, WHEEL, ["Mateo", "Noor"]);

        var back = await presenter.UpdateAsync(deck, WHEEL, 0);

        (Wheel(back).GetProperty("total").GetInt32(), Wheel(back).GetProperty("on").GetInt32(), Wheel(back).GetProperty("canSpin").GetBoolean())
            .ShouldBe((2, 1, false));
        Off(back).ShouldBe([0]);
    }

    [Test]
    public async Task Update_WhenAnEditPutAWheelUnderTheRoom_ShouldShowItBeforeSpinning()
    {
        var (deck, _) = await DeckAsync();
        var presenter = await PresentAsync(deck);
        var key = await StoreWheelAsync(deck, 1, Four);

        var shown = await presenter.UpdateAsync(deck, 1, 1);
        Draw.Queue(2);
        var next = await presenter.UpdateAsync(deck, 1, 1);

        (Step(shown), Wheel(shown).GetProperty("key").GetString(), Spinning(shown)).ShouldBe((0, key, false));
        (Step(next), Last(next)).ShouldBe((1, "Ploy"));
    }

    private static Task<JsonElement> OpenWheelAsync(PresentationStates presenter, string deck, int step)
        => presenter.Connection.InvokeAsync<JsonElement>(
            "UpdatePresentation", deck, new { slide = WHEEL, step, black = false, skipDeepDives = false, opening = true });
}
