using System.Text.Json;

namespace SlideWorks.WebApi.Tests.Presenting;

// The countdown a window brings back to a server that has no state for the deck (SW-614 C4). Every test joins a deck
// with no presentation yet, as after a restart.
[TestFixture]
[CancelAfter(60000)]
public class CountdownResumeTests : CountdownFixture
{
    [Test]
    public async Task Join_WhenResumingARunningCountdown_ShouldCarryOnFromTheTimeLeft()
    {
        var (deck, keys) = await DeckAsync(second: LAB);

        var (_, state) = await ResumeAsync(deck, 1, Sent(keys[1], "running", 5 * MINUTE));
        Clock.Advance(TimeSpan.FromMinutes(1));

        Shown(state).ShouldBe((keys[1], "running", 5 * MINUTE));
        Shown(await StateAsync(deck)).ShouldBe((keys[1], "running", 4 * MINUTE));
    }

    [TestCase("ready")]
    [TestCase("paused")]
    public async Task Join_WhenResumingAWaitingCountdown_ShouldKeepItWaiting(string waiting)
    {
        var (deck, keys) = await DeckAsync(second: LAB);

        var (_, state) = await ResumeAsync(deck, 2, Sent(keys[1], waiting, 3 * MINUTE));
        Clock.Advance(TimeSpan.FromMinutes(1));

        Shown(state).ShouldBe((keys[1], waiting, 3 * MINUTE));
        Shown(await StateAsync(deck)).ShouldBe((keys[1], waiting, 3 * MINUTE));
    }

    [Test]
    public async Task Join_WhenTheResumedCountdownsSlideIsNotInTheDeck_ShouldDropIt()
    {
        var (deck, _) = await DeckAsync(second: LAB);

        var (_, state) = await ResumeAsync(deck, 1, Sent(Guid.NewGuid().ToString("N"), "running", MINUTE));

        Shown(state).ShouldBeNull();
    }

    [Test]
    public async Task Join_WhenTheResumedCountdownHasANullKey_ShouldDropItAndJoin()
    {
        var (deck, _) = await DeckAsync(second: LAB);
        var sent = new { key = (string?)null, state = "paused", limitMs = MINUTE, setMs = MINUTE, warnMs = MINUTE, chime = false, leftMs = MINUTE };

        var (_, state) = await ResumeAsync(deck, 1, sent);

        Shown(state).ShouldBeNull();
    }

    [Test]
    public async Task Join_WhenTheResumedCountdownHasNoLeftMs_ShouldDropItAndJoin()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var sent = new { key = keys[1], state = "paused", limitMs = MINUTE, setMs = MINUTE, warnMs = MINUTE, chime = false };

        var (_, state) = await ResumeAsync(deck, 1, sent);

        Shown(state).ShouldBeNull();
    }

    [Test]
    public async Task GoLive_WhenResumedInADeckWithoutATimer_ShouldChangeNothing()
    {
        var (deck, _) = await DeckAsync();
        var (presenter, _) = await ResumeAsync(deck, 1, countdown: null);
        await presenter.UpdateAsync(deck, 2, 0);

        (await ChangeAsync(deck, presenter, () => GoLiveAsync(deck))).ShouldBe(NoChange);
    }

    [Test]
    public async Task Join_WhenResumingOnASlideWithATimer_ShouldNotStartIt()
    {
        var (deck, keys) = await DeckAsync(second: LAB);

        var (presenter, state) = await ResumeAsync(deck, 2, countdown: null);
        await presenter.UpdateAsync(deck, 1, 0);
        var back = await presenter.UpdateAsync(deck, 2, 0);

        Shown(state).ShouldBeNull();
        Shown(back).ShouldBe((keys[1], "ready", 5 * MINUTE));
    }

    [Test]
    public async Task Join_WhenResumingACountdownOfAnotherSlide_ShouldCountThatSlideAsUsed()
    {
        var (deck, keys) = await DeckAsync(third: LAB);
        var (presenter, _) = await ResumeAsync(deck, 1, Sent(keys[2], "paused", MINUTE));
        await presenter.SetCountdownAsync(deck, "clear", keys[2]);

        var state = await presenter.UpdateAsync(deck, 3, 0);

        Shown(state).ShouldBe((keys[2], "ready", 5 * MINUTE));
    }

    [Test]
    public async Task Join_WhenTheResumedNumbersAndLabelAreTooLarge_ShouldClampThem()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        // 30 characters as a reader counts them: each is a letter with a combining mark.
        var label = string.Concat(Enumerable.Repeat("é", 30));
        var sent = new { key = keys[1], state = "paused", limitMs = long.MaxValue, setMs = -5L, warnMs = MINUTE, label, chime = true, leftMs = long.MaxValue };

        var (_, state) = await ResumeAsync(deck, 2, sent);

        var countdown = Countdown(state)!.Value;
        (countdown.GetProperty("limitMs").GetInt64(), countdown.GetProperty("setMs").GetInt64(), countdown.GetProperty("leftMs").GetInt64())
            .ShouldBe((9 * 60 * MINUTE, 0L, 9 * 60 * MINUTE));
        countdown.GetProperty("label").GetString().ShouldBe(string.Concat(Enumerable.Repeat("é", 24)));
    }

    [Test]
    public async Task Join_WhenTheDeckAlreadyHasAPresentation_ShouldIgnoreTheResumedCountdown()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        await PresentAsync(deck);
        var second = await ConnectAsync();

        var joined = await second.JoinAsync(deck, "k-second", resume: Resume(2, Sent(keys[1], "running", MINUTE)));

        Shown(joined.GetProperty("state")).ShouldBeNull();
    }

    [Test]
    public async Task OpeningMove_WhenTheStateWasResumed_ShouldLeaveTheResumedCountdown()
    {
        var (deck, keys) = await DeckAsync(first: LAB);
        var (player, _) = await ResumeAsync(deck, 1, Sent(keys[0], "running", MINUTE));

        var opened = await player.OpenAtAsync(deck, 2);

        Shown(opened).ShouldBe((keys[0], "running", MINUTE));
    }

    private static object Sent(string key, string state, long leftMs)
        => new { key, state, limitMs = 5 * MINUTE, setMs = 5 * MINUTE, warnMs = MINUTE, label = "Lab 1", chime = false, leftMs };

    private static object Resume(int slide, object? countdown)
        => new { slide, step = 0, black = false, skipDeepDives = false, timer = new { state = "notStarted", elapsedMs = 0L }, countdown };

    private async Task<(PresentationStates Presenter, JsonElement State)> ResumeAsync(string deck, int slide, object? countdown)
    {
        var presenter = await ConnectAsync();
        var joined = await presenter.JoinAsync(deck, "k-presenter", resume: Resume(slide, countdown));
        return (presenter, joined.GetProperty("state"));
    }
}
