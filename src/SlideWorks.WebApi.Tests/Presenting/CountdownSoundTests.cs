using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Presenting;

// ReportCountdownSound and the countdown's soundBlocked over the hub (SW-614 C3, C7). Slide 2's timer has the chime on,
// slide 3's has it off.
[TestFixture]
[CancelAfter(60000)]
public class CountdownSoundTests : CountdownFixture
{
    [Test]
    public async Task ReportCountdownSound_WhenNoBigScreenHasSaid_ShouldLeaveSoundBlockedOff()
    {
        var (deck, _, presenter) = await OnBreakAsync();

        var state = await presenter.UpdateAsync(deck, 2, 0);

        SaysBlocked(state).ShouldBeFalse();
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task ReportCountdownSound_WhenTheOnlyBigScreenSays_ShouldSayItToEveryone(bool blocked)
    {
        var (deck, _, presenter) = await OnBreakAsync();
        var screen = await JoinedAsync(deck, "k-screen", "audience");

        var answer = await screen.ReportCountdownSoundAsync(deck, blocked);

        SaysBlocked(answer).ShouldBe(blocked);
        // The states of the joins and the move can still be on their way when those calls have answered.
        var seq = answer.GetProperty("seq").GetInt64();
        var seen = await presenter.NextAsync();
        while (seen.GetProperty("seq").GetInt64() < seq)
        {
            seen = await presenter.NextAsync();
        }
        seen.GetProperty("seq").GetInt64().ShouldBe(seq);
        SaysBlocked(seen).ShouldBe(blocked);
    }

    [TestCase(true, false, false)]
    [TestCase(false, true, false)]
    [TestCase(true, true, true)]
    public async Task ReportCountdownSound_WhenTwoBigScreensSay_ShouldBeBlockedOnlyWhenNoneWorks(bool first, bool second, bool expected)
    {
        var (deck, _, _) = await OnBreakAsync();
        var one = await JoinedAsync(deck, "k-one", "audience");
        var two = await JoinedAsync(deck, "k-two", "presenter");
        await one.ReportCountdownSoundAsync(deck, first);

        var state = await two.ReportCountdownSoundAsync(deck, second);

        SaysBlocked(state).ShouldBe(expected);
    }

    [Test]
    public async Task ReportCountdownSound_WhenTheSameIsSaidAgain_ShouldChangeNothing()
    {
        var (deck, _, _) = await OnBreakAsync();
        var screen = await JoinedAsync(deck, "k-screen", "audience");
        await screen.ReportCountdownSoundAsync(deck, true);

        var change = await ChangeAsync(deck, screen, () => screen.ReportCountdownSoundAsync(deck, true));

        change.ShouldBe(NoChange);
    }

    [Test]
    public async Task ReportCountdownSound_WhenNotJoined_ShouldRefuse()
    {
        var (deck, _, _) = await OnBreakAsync();
        var stranger = await ConnectAsync();

        var refused = await Should.ThrowAsync<HubException>(() => stranger.ReportCountdownSoundAsync(deck, true));

        refused.Message.ShouldContain(DeckHub.NOT_PRESENTING);
        SaysBlocked(await StateAsync(deck)).ShouldBeFalse();
    }

    [Test]
    public async Task ReportCountdownSound_WhenAPhoneWithoutControlSays_ShouldAcceptIt()
    {
        var (deck, _, _) = await OnBreakAsync();
        await JoinedAsync(deck, "k-holder", "phone");
        var other = await JoinedAsync(deck, "k-other", "phone");

        var state = await other.ReportCountdownSoundAsync(deck, true);

        SaysBlocked(state).ShouldBeTrue();
    }

    [Test]
    public async Task JoinPresentation_WhenABlockedWindowJoinsAgain_ShouldKeepWhatItSaid()
    {
        var (deck, _, _) = await OnBreakAsync();
        var screen = await JoinedAsync(deck, "k-screen", "audience");
        await screen.ReportCountdownSoundAsync(deck, true);

        var again = await ConnectAsync();
        var joined = await again.JoinAsync(deck, "k-screen", "audience");

        SaysBlocked(joined.GetProperty("state")).ShouldBeTrue();
    }

    [Test]
    public async Task LeavePresentation_WhenTheBlockedWindowLeaves_ShouldTakeItsReportWithIt()
    {
        var (deck, _, _) = await OnBreakAsync();
        var screen = await JoinedAsync(deck, "k-screen", "audience");
        await screen.ReportCountdownSoundAsync(deck, true);

        await screen.LeaveAsync(deck);

        SaysBlocked(await StateAsync(deck)).ShouldBeFalse();
    }

    [Test]
    public async Task LeavePresentation_WhenTheWorkingWindowLeaves_ShouldLeaveTheBlockedOnesReport()
    {
        var (deck, _, _) = await OnBreakAsync();
        var blocked = await JoinedAsync(deck, "k-blocked", "audience");
        var working = await JoinedAsync(deck, "k-working", "audience");
        await blocked.ReportCountdownSoundAsync(deck, true);
        await working.ReportCountdownSoundAsync(deck, false);

        await working.LeaveAsync(deck);

        SaysBlocked(await StateAsync(deck)).ShouldBeTrue();
    }

    [Test]
    public async Task ReportCountdownSound_WhenTheCountdownsChimeIsOff_ShouldLeaveSoundBlockedOff()
    {
        var (deck, _, presenter) = await OnBreakAsync();
        await presenter.ReportCountdownSoundAsync(deck, true);

        var state = await presenter.UpdateAsync(deck, 3, 0);

        // The break, not started, gave way to slide 3's countdown, which has no chime.
        Countdown(state)!.Value.GetProperty("chime").GetBoolean().ShouldBeFalse();
        SaysBlocked(state).ShouldBeFalse();
    }

    [Test]
    public async Task ReportCountdownSound_WhenItComesBeforeTheOpeningMove_ShouldNotStopIt()
    {
        var (deck, keys) = await DeckAsync(first: LAB, second: BREAK);
        var player = await JoinedAsync(deck, "k-player", "presenter");
        await player.ReportCountdownSoundAsync(deck, false);

        var state = await player.OpenAtAsync(deck, 2);

        Countdown(state)!.Value.GetProperty("key").GetString().ShouldBe(keys[1]);
    }

    // Slide 2 on screen with its timer (chime on) waiting for Start, and a presenter window that drives.
    private async Task<(string Deck, string[] Keys, PresentationStates Presenter)> OnBreakAsync()
    {
        var (deck, keys) = await DeckAsync(second: BREAK, third: LAB.Replace("onArrival", "manual", StringComparison.Ordinal));
        var presenter = await JoinedAsync(deck, "k-presenter", "presenter");
        await presenter.UpdateAsync(deck, 2, 0);
        return (deck, keys, presenter);
    }

    private async Task<PresentationStates> JoinedAsync(string deck, string clientId, string role)
    {
        var connection = await ConnectAsync();
        await connection.JoinAsync(deck, clientId, role);
        return connection;
    }

    private static bool SaysBlocked(JsonElement state)
        => Countdown(state) is { } countdown && countdown.TryGetProperty("soundBlocked", out var blocked) && blocked.GetBoolean();
}
