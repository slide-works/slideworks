namespace SlideWorks.WebApi.Tests.Presenting;

// SetWheel against a live presentation (SW-623 C2, C4).
[TestFixture]
[CancelAfter(60000)]
public class WheelCommandTests : WheelFixture
{
    [Test]
    public async Task SetWheel_WhenSpin_ShouldSpinAndTakeTheStep()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, WHEEL, 0);
        Draw.Queue(1);

        var state = await presenter.SetWheelAsync(deck, Command("spin", key));

        (Step(state), Last(state), Spinning(state)).ShouldBe((1, "Noor", true));
    }

    [Test]
    public async Task SetWheel_WhenSpinAfterAResult_ShouldTakeThePickOffFirst()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var first = await SpinAsync(presenter, deck, pick: 1);
        Land();
        // The third entry is the second place once Noor is off.
        Draw.Queue(1);

        var second = await presenter.SetWheelAsync(deck, Command("spin", key));

        (Last(second), Step(second)).ShouldBe(("Ploy", 1));
        Off(second).ShouldBe([1]);
        Before(second).ShouldBe(["Noor"]);
        SpinId(second).ShouldBe(SpinId(first) + 6000);
    }

    [Test]
    public async Task SetWheel_WhenAnEditPutAWheelUnderTheRoom_ShouldAnswerWithTheWheel()
    {
        var (deck, _) = await DeckAsync();
        var presenter = await PresentAsync(deck);
        var key = await StoreWheelAsync(deck, 1, Four);
        Draw.Queue(2);

        var spun = await presenter.SetWheelAsync(deck, Command("spin", key));

        HasWheel(spun).ShouldBeTrue();
        (Step(spun), Wheel(spun).GetProperty("key").GetString(), Last(spun), Spinning(spun)).ShouldBe((1, key, "Ploy", true));
    }

    [Test]
    public async Task SetWheel_WhenTakeOffThenPutBack_ShouldChangeWhoIsOn()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, WHEEL, 0);

        var taken = await presenter.SetWheelAsync(deck, Command("takeOff", key, 2));
        var back = await presenter.SetWheelAsync(deck, Command("putBack", key, 2));

        (Wheel(taken).GetProperty("on").GetInt32(), Step(taken)).ShouldBe((3, 0));
        Off(taken).ShouldBe([2]);
        Wheel(back).GetProperty("on").GetInt32().ShouldBe(4);
        Off(back).ShouldBeEmpty();
    }

    [Test]
    public async Task SetWheel_WhenKeepIn_ShouldLeaveThePickOnAtTheNextSpin()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await SpinAsync(presenter, deck, pick: 1);
        Land();

        var kept = await presenter.SetWheelAsync(deck, Command("keepIn", key));
        Draw.Queue(1);
        var next = await presenter.SetWheelAsync(deck, Command("spin", key));

        Wheel(kept).GetProperty("stays").GetBoolean().ShouldBeTrue();
        (Last(next), Wheel(next).GetProperty("on").GetInt32()).ShouldBe(("Noor", 4));
    }

    [Test]
    public async Task SetWheel_WhenReset_ShouldForgetThePicksAndGoToStepZero()
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await SpinAsync(presenter, deck, pick: 1);
        Land();

        var reset = await presenter.SetWheelAsync(deck, Command("reset", key));
        Draw.Queue(0);
        // At once after the reset: the move is Next, not the entering move sent again.
        var next = await presenter.UpdateAsync(deck, WHEEL, 1);

        (Step(reset), Last(reset), Wheel(reset).GetProperty("on").GetInt32()).ShouldBe((0, null, 4));
        (Step(next), Last(next), Spinning(next)).ShouldBe((1, "Ben", true));
    }

    [TestCase("spin", null)]
    [TestCase("keepIn", null)]
    [TestCase("takeOff", 2)]
    [TestCase("reset", null)]
    public async Task SetWheel_WhenSentDuringASpin_ShouldSendNothing(string command, int? index)
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var spun = await SpinAsync(presenter, deck, pick: 1);
        Clock.Advance(TimeSpan.FromMilliseconds(4999));

        var sent = await SendAsync(presenter, deck, Command(command, key, index), Seq(spun));

        sent.ShouldBe(Nothing(Seq(spun)));
    }

    [TestCase("keepIn", null)]
    [TestCase("takeOff", null)]
    [TestCase("takeOff", 9)]
    [TestCase("putBack", 2)]
    [TestCase("reset", null)]
    public async Task SetWheel_WhenItChangesNothing_ShouldSendNothing(string command, int? index)
    {
        var (deck, key) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var arrived = await presenter.UpdateAsync(deck, WHEEL, 0);

        var sent = await SendAsync(presenter, deck, Command(command, key, index), Seq(arrived));

        sent.ShouldBe(Nothing(Seq(arrived)));
    }

    [TestCase("0f8c2f5a4b7e4c1d9a3e6b2d7c5f1a90")]
    [TestCase("k")]
    [TestCase("")]
    [TestCase(null)]
    public async Task SetWheel_WhenTheKeyIsNotTheWheelOnScreen_ShouldSendNothing(string? key)
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var arrived = await presenter.UpdateAsync(deck, WHEEL, 0);

        var sent = await SendAsync(presenter, deck, new { command = "spin", key }, Seq(arrived));

        sent.ShouldBe(Nothing(Seq(arrived)));
    }

    // What a call that sends nothing leaves: the seq it returned, what the observers were told of it, and the seqs of a
    // change made afterwards and of the next state the window receives, which is that change's.
    private static (long Returned, int Told, long Marker, long Received) Nothing(long seq) => (seq, 0, seq + 1, seq + 1);

    private async Task<(long Returned, int Told, long Marker, long Received)> SendAsync(
        PresentationStates presenter, string deck, object request, long seq)
    {
        await NextAtLeastAsync(presenter, seq);
        Told(deck);

        var returned = await presenter.SetWheelAsync(deck, request);
        var told = Told(deck).Count;
        var marker = await presenter.UpdateAsync(deck, WHEEL, Step(returned), black: true);
        var received = await presenter.NextAsync();

        return (Seq(returned), told, Seq(marker), Seq(received));
    }
}
