namespace SlideWorks.WebApi.Tests.Presenting;

// What Go live does to the wheels (SW-623 C4).
[TestFixture]
[CancelAfter(60000)]
public class WheelGoLiveTests : WheelFixture
{
    private const int OTHER_WHEEL = 3;

    [Test]
    public async Task GoLive_WhenWheelsWereSpunInRehearsal_ShouldForgetThemAll()
    {
        var (deck, key) = await WheelDeckAsync();
        await StoreWheelAsync(deck, OTHER_WHEEL, Four);
        var presenter = await PresentAsync(deck);
        Draw.Queue(0);
        await presenter.UpdateAsync(deck, OTHER_WHEEL, 0);
        await presenter.UpdateAsync(deck, OTHER_WHEEL, 1);
        var spun = await SpinAsync(presenter, deck, pick: 1);

        await GoLiveAsync(deck);
        var live = await StateAsync(deck);
        var other = await presenter.UpdateAsync(deck, OTHER_WHEEL, 0);

        (Seq(live), Step(live), Last(live), Spinning(live)).ShouldBe((Seq(spun) + 1, 0, null, false));
        Wheel(live).GetProperty("key").GetString().ShouldBe(key);
        (Step(other), Last(other)).ShouldBe((0, null));
    }

    [Test]
    public async Task GoLive_WhenTheDeckIsLiveAlready_ShouldForgetNoWheel()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await GoLiveAsync(deck);
        var spun = await SpinAsync(presenter, deck, pick: 1);

        await GoLiveAsync(deck);
        var state = await StateAsync(deck);

        (Seq(state), Step(state), Last(state)).ShouldBe((Seq(spun), 1, "Noor"));
    }

    [Test]
    public async Task GoLive_WhenTheRoomHasLeftASpunWheel_ShouldForgetIt()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        await SpinAsync(presenter, deck, pick: 1);
        var left = await presenter.UpdateAsync(deck, 3, 0);

        await GoLiveAsync(deck);
        var live = await StateAsync(deck);
        var back = await presenter.UpdateAsync(deck, WHEEL, 0);

        (Seq(live), live.GetProperty("slide").GetInt32(), HasWheel(live)).ShouldBe((Seq(left) + 1, 3, false));
        (Step(back), Last(back)).ShouldBe((0, null));
    }

    [Test]
    public async Task GoLive_WhenNoWheelWasUsed_ShouldSendNothing()
    {
        var (deck, _) = await WheelDeckAsync();
        var presenter = await PresentAsync(deck);
        var arrived = await presenter.UpdateAsync(deck, WHEEL, 0);

        await GoLiveAsync(deck);

        Seq(await StateAsync(deck)).ShouldBe(Seq(arrived));
    }
}
