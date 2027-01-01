using SlideWorks.Core.Wheels;

namespace SlideWorks.UnitTest.Wheels;

[TestFixture]
public class WheelRulesTests
{
    private static readonly WheelFacts Four = new(["Ben", "Noor", "Ploy", "Mateo"], false);

    private static readonly WheelFacts FourThatStay = Four with { Keeps = true };

    [Test]
    public void Spin_WhenNeverSpun_ShouldPickFromEveryEntry()
    {
        var draw = new QueuedDraw(2);

        var result = WheelRules.Apply(WheelRules.New(Four), Four, WheelCommand.Spin, null, false, draw);

        result.Changed.ShouldBeTrue();
        result.State.Last.ShouldBe(new WheelPick(2, "Ploy"));
        result.State.Off.ShouldBeEmpty();
        result.State.Before.ShouldBeEmpty();
        result.State.Stays.ShouldBeFalse();
        result.State.Land.ShouldBe(0.2);
        draw.Counts.ShouldBe([4]);
    }

    [Test]
    public void Spin_WhenTheLastPickDoesNotStay_ShouldTakeItOffFirst()
    {
        var draw = new QueuedDraw(1, 1);
        var first = Spin(WheelRules.New(Four), Four, draw);

        var second = Spin(first, Four, draw);

        second.Off.ShouldBe([new WheelMark(1, "Noor", true)]);
        second.Last.ShouldBe(new WheelPick(2, "Ploy"));
        second.Before.ShouldBe(["Noor"]);
        draw.Counts.ShouldBe([4, 3]);
    }

    [Test]
    public void Spin_WhenTheLastPickStays_ShouldKeepItInTheDraw()
    {
        var draw = new QueuedDraw(1, 1);
        var first = Spin(WheelRules.New(FourThatStay), FourThatStay, draw);

        var second = Spin(first, FourThatStay, draw);

        second.Stays.ShouldBeTrue();
        second.Off.ShouldBeEmpty();
        second.Last.ShouldBe(new WheelPick(1, "Noor"));
        second.Before.ShouldBe(["Noor"]);
        draw.Counts.ShouldBe([4, 4]);
    }

    [Test]
    public void Spin_WhenItIsSpinning_ShouldChangeNothing()
    {
        var state = Spin(WheelRules.New(Four), Four, new QueuedDraw(1));

        foreach (var command in Enum.GetValues<WheelCommand>())
        {
            var draw = new QueuedDraw(0);

            var result = WheelRules.Apply(state, Four, command, 0, true, draw);

            result.Changed.ShouldBeFalse(command.ToString());
            result.State.ShouldBeSameAs(state, command.ToString());
            draw.Counts.ShouldBeEmpty(command.ToString());
        }
    }

    [Test]
    public void Spin_WhenOneIsLeftBesideTheLastPick_ShouldSpinThatOne()
    {
        var facts = new WheelFacts(["Ben", "Noor"], false);
        var draw = new QueuedDraw(0, 0);
        var first = Spin(WheelRules.New(facts), facts, draw);

        var second = Spin(first, facts, draw);

        second.Last.ShouldBe(new WheelPick(1, "Noor"));
        second.Off.ShouldBe([new WheelMark(0, "Ben", true)]);
        WheelRules.CanSpin(second).ShouldBeFalse();
        draw.Counts.ShouldBe([2, 1]);
    }

    [Test]
    public void Spin_WhenTwoPicksHaveTheSameName_ShouldListBoth()
    {
        var facts = new WheelFacts(["Sam", "Sam", "Alex", "Mira"], false);
        var draw = new QueuedDraw(0, 0, 0);

        var state = Spin(Spin(Spin(WheelRules.New(facts), facts, draw), facts, draw), facts, draw);

        state.Before.ShouldBe(["Sam", "Sam"]);
        state.Off.ShouldBe([new WheelMark(0, "Sam", true), new WheelMark(1, "Sam", true)]);
    }

    [Test]
    public void Spin_WhenFourAreAlreadyBefore_ShouldKeepTheNewestFour()
    {
        var draw = new QueuedDraw(0, 1, 2, 3, 0, 1);
        var state = WheelRules.New(FourThatStay);

        for (var spin = 0; spin < 6; spin++)
        {
            state = Spin(state, FourThatStay, draw);
        }

        state.Before.ShouldBe(["Ben", "Mateo", "Ploy", "Noor"]);
    }

    [Test]
    public void CanSpin_WhenOnlyOneIsOn_ShouldBeFalse()
    {
        var alone = WheelRules.New(Four) with { Off = [Mark(0), Mark(1), Mark(2)] };
        var picked = alone with { Last = new WheelPick(3, "Mateo") };
        var stays = picked with { Stays = true };

        foreach (var state in new[] { alone, picked, stays })
        {
            var draw = new QueuedDraw(0);

            var result = WheelRules.Apply(state, Four, WheelCommand.Spin, null, false, draw);

            WheelRules.CanSpin(state).ShouldBeFalse();
            result.Changed.ShouldBeFalse();
            draw.Counts.ShouldBeEmpty();
        }
    }

    [Test]
    public void KeepIn_WhenThereIsALastPick_ShouldMakeItStayOnce()
    {
        var state = Spin(WheelRules.New(Four), Four, new QueuedDraw(1));

        var kept = Apply(state, Four, WheelCommand.KeepIn);
        var again = Apply(kept.State, Four, WheelCommand.KeepIn);

        kept.Changed.ShouldBeTrue();
        kept.State.Stays.ShouldBeTrue();
        again.Changed.ShouldBeFalse();
        Apply(WheelRules.New(Four), Four, WheelCommand.KeepIn).Changed.ShouldBeFalse();
    }

    [Test]
    public void TakeOff_WhenItIsTheLastPick_ShouldKeepTheResult()
    {
        var state = Spin(WheelRules.New(FourThatStay), FourThatStay, new QueuedDraw(1));

        var taken = Apply(state, FourThatStay, WheelCommand.TakeOff, 1);
        var again = Apply(taken.State, FourThatStay, WheelCommand.TakeOff, 1);

        taken.Changed.ShouldBeTrue();
        taken.State.Stays.ShouldBeFalse();
        taken.State.Last.ShouldBe(new WheelPick(1, "Noor"));
        taken.State.Off.ShouldBeEmpty();
        again.Changed.ShouldBeFalse();
    }

    [Test]
    public void TakeOff_WhenItIsAnotherEntry_ShouldTakeItOffNotPicked()
    {
        var first = Apply(WheelRules.New(Four), Four, WheelCommand.TakeOff, 2).State;

        var second = Apply(first, Four, WheelCommand.TakeOff, 0);

        second.State.Off.ShouldBe([new WheelMark(0, "Ben", false), new WheelMark(2, "Ploy", false)]);
        Apply(second.State, Four, WheelCommand.TakeOff, 2).Changed.ShouldBeFalse();
    }

    [Test]
    public void PutBack_WhenItIsOff_ShouldPutItOnAgain()
    {
        var off = Apply(WheelRules.New(Four), Four, WheelCommand.TakeOff, 2).State;

        var back = Apply(off, Four, WheelCommand.PutBack, 2);

        back.Changed.ShouldBeTrue();
        back.State.Off.ShouldBeEmpty();
        Apply(back.State, Four, WheelCommand.PutBack, 2).Changed.ShouldBeFalse();
    }

    [Test]
    public void TakeOff_WhenThereIsNoIndex_ShouldTakeOffTheLastPickWhereItIsNow()
    {
        var state = Spin(WheelRules.New(FourThatStay), FourThatStay, new QueuedDraw(1));
        var edited = FourThatStay with { Entries = ["Alex", "Ben", "Noor", "Ploy", "Mateo"] };

        var result = Apply(state, edited, WheelCommand.TakeOff);

        result.Changed.ShouldBeTrue();
        result.State.Stays.ShouldBeFalse();
        result.State.Last.ShouldBe(new WheelPick(2, "Noor"));
        result.State.Off.ShouldBeEmpty();
    }

    [Test]
    public void TakeOff_WhenThereIsNoIndexAndNoLastPick_ShouldChangeNothing()
    {
        var state = WheelRules.New(Four);

        var result = Apply(state, Four, WheelCommand.TakeOff);

        result.Changed.ShouldBeFalse();
        result.State.ShouldBeSameAs(state);
    }

    [TestCase(WheelCommand.TakeOff, -1)]
    [TestCase(WheelCommand.TakeOff, 4)]
    [TestCase(WheelCommand.TakeOff, null)]
    [TestCase(WheelCommand.PutBack, -1)]
    [TestCase(WheelCommand.PutBack, 4)]
    [TestCase(WheelCommand.PutBack, null)]
    public void Apply_WhenTheIndexIsNoEntry_ShouldChangeNothing(WheelCommand command, int? index)
    {
        var state = WheelRules.New(Four) with { Off = [Mark(0)] };

        var result = Apply(state, Four, command, index);

        result.Changed.ShouldBeFalse();
        result.State.ShouldBeSameAs(state);
    }

    [Test]
    public void Reset_WhenSpun_ShouldForgetMarksAndPicks()
    {
        var draw = new QueuedDraw(0, 0);
        var state = Spin(Spin(WheelRules.New(Four), Four, draw), Four, draw);

        var reset = Apply(state, Four, WheelCommand.Reset);

        reset.Changed.ShouldBeTrue();
        reset.State.Off.ShouldBeEmpty();
        reset.State.Last.ShouldBeNull();
        reset.State.Before.ShouldBeEmpty();
        Apply(reset.State, Four, WheelCommand.Reset).Changed.ShouldBeFalse();
    }

    [Test]
    public void Reset_WhenEveryMarkedEntryWasRemoved_ShouldStillClear()
    {
        var state = WheelRules.New(Four) with { Off = [Mark(3)] };
        var edited = new WheelFacts(["Ben", "Noor"], false);

        var result = Apply(state, edited, WheelCommand.Reset);

        result.Changed.ShouldBeTrue();
        result.State.Total.ShouldBe(2);
        result.State.Off.ShouldBeEmpty();
    }

    [Test]
    public void Apply_WhenTheEntriesWereEdited_ShouldFollowTheNames()
    {
        var state = new WheelState(
            4, [new WheelMark(0, "Ben", true), Mark(2)], new WheelPick(1, "Noor"), true, ["Ben"], 0.2);
        var edited = new WheelFacts(["Noor", "Mateo", "Ploy", "Ben", "Alex"], false);

        var result = Apply(state, edited, WheelCommand.TakeOff, 4);

        result.State.Total.ShouldBe(5);
        result.State.Last.ShouldBe(new WheelPick(0, "Noor"));
        result.State.Stays.ShouldBeTrue();
        result.State.Off.ShouldBe(
            [new WheelMark(2, "Ploy", false), new WheelMark(3, "Ben", true), new WheelMark(4, "Alex", false)]);
    }

    [Test]
    public void Apply_WhenAMarkedNameIsThereTwice_ShouldKeepMarksOnTheRightOne()
    {
        var state = new WheelState(
            3, [new WheelMark(1, "Sam", true), new WheelMark(2, "Alex", false)], null, false, [], 0);
        var swapped = new WheelFacts(["Sam", "Sam", "Mira", "Alex"], false);

        var result = Apply(state, swapped, WheelCommand.TakeOff, 2);

        result.State.Off.ShouldBe(
            [new WheelMark(1, "Sam", true), new WheelMark(2, "Mira", false), new WheelMark(3, "Alex", false)]);
    }

    [Test]
    public void Apply_WhenAMarkMovedOntoARepeatedName_ShouldTakeOneNobodyHas()
    {
        var state = new WheelState(
            3, [new WheelMark(0, "Sam", true), new WheelMark(2, "Sam", false)], null, false, [], 0);
        var edited = new WheelFacts(["Alex", "Mira", "Sam", "Sam"], false);

        var result = Apply(state, edited, WheelCommand.TakeOff, 0);

        result.State.Off.ShouldBe(
            [new WheelMark(0, "Alex", false), new WheelMark(2, "Sam", false), new WheelMark(3, "Sam", true)]);
    }

    [Test]
    public void Apply_WhenTheLastPickWasRemoved_ShouldDropIt()
    {
        var state = new WheelState(4, [], new WheelPick(1, "Noor"), true, ["Ben"], 0.2);
        var edited = new WheelFacts(["Ben", "Ploy", "Mateo"], false);
        var draw = new QueuedDraw(0);

        var result = WheelRules.Apply(state, edited, WheelCommand.Spin, null, false, draw);

        result.State.Off.ShouldBeEmpty();
        result.State.Before.ShouldBe(["Ben"]);
        result.State.Last.ShouldBe(new WheelPick(0, "Ben"));
        draw.Counts.ShouldBe([3]);
    }

    [Test]
    public void Apply_WhenAnEditedStateHasNothingToChange_ShouldKeepTheOldState()
    {
        var state = new WheelState(4, [Mark(2)], new WheelPick(1, "Noor"), true, [], 0.2);
        var edited = new WheelFacts(["Noor", "Ploy"], false);

        var result = Apply(state, edited, WheelCommand.KeepIn);

        result.Changed.ShouldBeFalse();
        result.State.ShouldBeSameAs(state);
    }

    [Test]
    public void Spin_WhenAKeptInPickWasOnARemovingWheel_ShouldNotStayAfterTheNextSpin()
    {
        var draw = new QueuedDraw(1, 2);
        var kept = Apply(Spin(WheelRules.New(Four), Four, draw), Four, WheelCommand.KeepIn).State;

        var second = Spin(kept, Four, draw);

        second.Off.ShouldBeEmpty();
        second.Stays.ShouldBeFalse();
    }

    [Test]
    public void Match_WhenNothingChanged_ShouldGiveTheSameState()
    {
        var state = new WheelState(4, [Mark(2), Mark(3)], new WheelPick(1, "Noor"), true, ["Ben"], 0.2);

        var matched = WheelRules.Match(state, Four);

        matched.ShouldBeSameAs(state);
    }

    [Test]
    public void Match_WhenOnlyTheCountChanged_ShouldCountTheEntries()
    {
        var state = new WheelState(4, [Mark(0)], null, false, [], 0);
        var longer = Four with { Entries = [.. Four.Entries, "Alex"] };

        var matched = WheelRules.Match(state, longer);

        matched.Total.ShouldBe(5);
        matched.Off.ShouldBe([Mark(0)]);
    }

    [Test]
    public void Match_WhenTheLastPickHoldsTheOnlyPlaceLeft_ShouldDropTheMark()
    {
        var state = new WheelState(3, [new WheelMark(0, "Sam", true)], new WheelPick(1, "Sam"), false, [], 0);
        var edited = new WheelFacts(["Alex", "Sam", "Mira"], false);

        var matched = WheelRules.Match(state, edited);

        matched.Last.ShouldBe(new WheelPick(1, "Sam"));
        matched.Off.ShouldBeEmpty();
    }

    [Test]
    public void Match_WhenOneNameIsLeftForAMarkAndTheLastPick_ShouldPlaceTheLastPickFirst()
    {
        var state = new WheelState(3, [new WheelMark(0, "Sam", true)], new WheelPick(1, "Sam"), false, [], 0);
        var edited = new WheelFacts(["Alex", "Mira", "Sam"], false);

        var matched = WheelRules.Match(state, edited);

        matched.Last.ShouldBe(new WheelPick(2, "Sam"));
        matched.Off.ShouldBeEmpty();
    }

    [TestCase(0, true)]
    [TestCase(4999, true)]
    [TestCase(5000, false)]
    public void IsSpinning_WhenTimeHasPassed_ShouldLandAtFiveSeconds(int ms, bool expected)
    {
        var spinning = WheelRules.IsSpinning(TimeSpan.FromMilliseconds(ms));

        spinning.ShouldBe(expected);
    }

    private static WheelMark Mark(int index) => new(index, Four.Entries[index], false);

    private static WheelState Spin(WheelState state, WheelFacts facts, IWheelDraw draw)
        => WheelRules.Apply(state, facts, WheelCommand.Spin, null, false, draw).State;

    // For the commands that draw nothing: the empty queue throws if one does.
    private static WheelRules.Result Apply(WheelState state, WheelFacts facts, WheelCommand command, int? index = null)
        => WheelRules.Apply(state, facts, command, index, false, new QueuedDraw());
}
