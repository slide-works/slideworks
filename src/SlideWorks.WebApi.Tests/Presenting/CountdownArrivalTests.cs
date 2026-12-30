using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Presenting;

// What arriving on a slide, the player's opening move and Go live do to the countdown (SW-614 C4).
[TestFixture]
[CancelAfter(60000)]
public class CountdownArrivalTests : CountdownFixture
{
    [Test]
    public async Task Update_WhenArrivingOnASlideWithATimer_ShouldStartIt()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);

        var state = await presenter.UpdateAsync(deck, 2, 0);

        Shown(state).ShouldBe((keys[1], "running", 5 * MINUTE));
        var countdown = Countdown(state)!.Value;
        countdown.EnumerateObject().Select(p => p.Name).ShouldBe(["key", "state", "limitMs", "setMs", "warnMs", "label", "chime", "clock"]);
        (countdown.GetProperty("setMs").GetInt64(), countdown.GetProperty("warnMs").GetInt64(), countdown.GetProperty("label").GetString())
            .ShouldBe((5 * MINUTE, MINUTE, "Lab 1"));
    }

    [Test]
    public async Task Update_WhenArrivingOnAManualTimer_ShouldWaitForStart()
    {
        var (deck, keys) = await DeckAsync(second: BREAK);
        var presenter = await PresentAsync(deck);

        var state = await presenter.UpdateAsync(deck, 2, 0);

        Shown(state).ShouldBe((keys[1], "ready", 4 * MINUTE));
        Countdown(state)!.Value.TryGetProperty("clock", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Join_WhenTheFirstSlideHasATimer_ShouldStartItAsItCreates()
    {
        var (deck, keys) = await DeckAsync(first: LAB);
        var presenter = await ConnectAsync();

        var joined = await presenter.JoinAsync(deck, "k-presenter");

        Shown(joined.GetProperty("state")).ShouldBe((keys[0], "running", 5 * MINUTE));
    }

    [Test]
    public async Task Update_WhenTheSlideIsTheTimerLayout_ShouldLabelTheCountdownWithItsHeadline()
    {
        var (deck, _) = await DeckAsync();
        await StoreTimerAsync(deck, 2, """{"seconds":60,"start":"onArrival","chime":false}""", "timer", """{"headline":"Lab 2"}""");
        var presenter = await PresentAsync(deck);

        var state = await presenter.UpdateAsync(deck, 2, 0);

        Countdown(state)!.Value.GetProperty("label").GetString().ShouldBe("Lab 2");
    }

    [Test]
    public async Task Update_WhenAMovePastTheEndLandsOnATimer_ShouldStartIt()
    {
        var (deck, keys) = await DeckAsync(third: LAB);
        var presenter = await PresentAsync(deck);

        var state = await presenter.UpdateAsync(deck, 99, 0);

        Shown(state).ShouldBe((keys[2], "running", 5 * MINUTE));
    }

    [Test]
    public async Task Update_WhenOnlyTheStepOrBlackoutChanges_ShouldNotArriveAgain()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.SetCountdownAsync(deck, "clear", keys[1]);

        var step = await presenter.UpdateAsync(deck, 2, 1);
        var black = await presenter.UpdateAsync(deck, 2, 1, black: true);
        var screen = await ConnectAsync();
        await screen.JoinAsync(deck, "k-screen", "audience");

        Shown(step).ShouldBeNull();
        Shown(black).ShouldBeNull();
        Shown(await StateAsync(deck)).ShouldBeNull();
    }

    [Test]
    public async Task Update_WhenTheDeckGainsATimerOnTheSlideOnScreen_ShouldNotStartIt()
    {
        var (deck, _) = await DeckAsync();
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await StoreTimerAsync(deck, 2, LAB);

        var state = await presenter.UpdateAsync(deck, 2, 1);

        Shown(state).ShouldBeNull();
    }

    [Test]
    public async Task Update_WhenComingBackToTheCountdownsSlide_ShouldLeaveItAsItIs()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        Clock.Advance(TimeSpan.FromSeconds(30));

        var away = await presenter.UpdateAsync(deck, 1, 0);
        Clock.Advance(TimeSpan.FromSeconds(30));
        var back = await presenter.UpdateAsync(deck, 2, 0);

        Shown(away).ShouldBe((keys[1], "running", 5 * MINUTE - 30_000));
        Shown(back).ShouldBe((keys[1], "running", 4 * MINUTE));
    }

    [TestCase("start")]
    [TestCase("pause")]
    public async Task Update_WhenAnotherSlidesCountdownHasTimeLeft_ShouldLeaveItAndLetThisSlideWait(string command)
    {
        var (deck, keys) = await DeckAsync(second: BREAK, third: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.SetCountdownAsync(deck, "start", keys[1]);
        if (command == "pause")
        {
            await presenter.SetCountdownAsync(deck, "pause", keys[1]);
        }

        var state = await presenter.UpdateAsync(deck, 3, 0);

        Shown(state).ShouldBe((keys[1], command == "pause" ? "paused" : "running", 4 * MINUTE));
    }

    [Test]
    public async Task Update_WhenAnotherSlidesCountdownIsOnlyReady_ShouldStartThisSlides()
    {
        var (deck, keys) = await DeckAsync(second: BREAK, third: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);

        var state = await presenter.UpdateAsync(deck, 3, 0);

        Shown(state).ShouldBe((keys[2], "running", 5 * MINUTE));
    }

    [TestCase(1)]
    [TestCase(3)]
    public async Task Update_WhenArrivingElsewhereAfterTheTimeRanOut_ShouldEndTheCountdown(int slide)
    {
        var (deck, _) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        Clock.Advance(TimeSpan.FromMinutes(6));

        var state = await presenter.UpdateAsync(deck, slide, 0);

        Shown(state).ShouldBeNull();
    }

    [Test]
    public async Task Update_WhenArrivingOnATimerAfterAnotherRanOut_ShouldStartIt()
    {
        var (deck, keys) = await DeckAsync(second: LAB, third: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        Clock.Advance(TimeSpan.FromMinutes(6));

        var state = await presenter.UpdateAsync(deck, 3, 0);

        Shown(state).ShouldBe((keys[2], "running", 5 * MINUTE));
    }

    [Test]
    public async Task Update_WhenComingBackToASlideWhoseTimerHasRun_ShouldWaitForStart()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        Clock.Advance(TimeSpan.FromMinutes(6));
        await presenter.UpdateAsync(deck, 1, 0);

        var state = await presenter.UpdateAsync(deck, 2, 0);

        Shown(state).ShouldBe((keys[1], "ready", 5 * MINUTE));
    }

    [Test]
    public async Task Update_WhenComingBackToASlideWhoseTimerWasCleared_ShouldWaitForStart()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.SetCountdownAsync(deck, "clear", keys[1]);
        await presenter.UpdateAsync(deck, 1, 0);

        var state = await presenter.UpdateAsync(deck, 2, 0);

        Shown(state).ShouldBe((keys[1], "ready", 5 * MINUTE));
    }

    [Test]
    public async Task OpeningMove_WhenTheFirstSlideHasATimer_ShouldEndItAndStartTheSlidesOwn()
    {
        var (deck, keys) = await DeckAsync(first: LAB, third: LAB);
        var player = await PresentAsync(deck);
        Clock.Advance(TimeSpan.FromSeconds(5));

        var opened = await player.OpenAtAsync(deck, 3);
        await player.SetCountdownAsync(deck, "clear", keys[2]);
        var first = await player.UpdateAsync(deck, 1, 0);

        Shown(opened).ShouldBe((keys[2], "running", 5 * MINUTE));
        Shown(first).ShouldBe((keys[0], "running", 5 * MINUTE));
    }

    [Test]
    public async Task OpeningMove_WhenToASlideWithoutATimer_ShouldEndTheFirstSlidesCountdown()
    {
        var (deck, _) = await DeckAsync(first: LAB);
        var player = await PresentAsync(deck);

        var opened = await player.OpenAtAsync(deck, 2);

        Shown(opened).ShouldBeNull();
    }

    // The talk begins on slide 1, so its countdown begins with the talk, at whatever step the player was on.
    [TestCase(0)]
    [TestCase(1)]
    public async Task OpeningMove_WhenToTheFirstSlide_ShouldStartItsCountdownAgain(int step)
    {
        var (deck, keys) = await DeckAsync(first: LAB);
        await SetStepsAsync(deck, 1, 2);
        var player = await PresentAsync(deck);
        Clock.Advance(TimeSpan.FromSeconds(5));

        var opened = await player.Connection.InvokeAsync<JsonElement>(
            "UpdatePresentation", deck, new { slide = 1, step, black = false, skipDeepDives = false, opening = true });

        opened.GetProperty("step").GetInt32().ShouldBe(step);
        Shown(opened).ShouldBe((keys[0], "running", 5 * MINUTE));
    }

    [Test]
    public async Task OpeningMove_WhenSentAgain_ShouldBeIgnored()
    {
        var (deck, keys) = await DeckAsync(first: BREAK, second: LAB, third: LAB);
        var player = await PresentAsync(deck);
        await player.OpenAtAsync(deck, 2);

        var again = await player.OpenAtAsync(deck, 3);

        Shown(again).ShouldBe((keys[1], "running", 5 * MINUTE));
    }

    [Test]
    public async Task OpeningMove_WhenAfterAnotherMove_ShouldBeIgnored()
    {
        var (deck, keys) = await DeckAsync(first: LAB, third: LAB);
        var player = await PresentAsync(deck);
        await player.UpdateAsync(deck, 2, 0);

        var opened = await player.OpenAtAsync(deck, 3);

        Shown(opened).ShouldBe((keys[0], "running", 5 * MINUTE));
    }

    [Test]
    public async Task OpeningMove_WhenAfterATalkTimerCommand_ShouldBeIgnored()
    {
        var (deck, keys) = await DeckAsync(first: LAB, third: LAB);
        var player = await PresentAsync(deck);
        await player.SetTimerAsync(deck, "resume");

        var opened = await player.OpenAtAsync(deck, 3);

        Shown(opened).ShouldBe((keys[0], "running", 5 * MINUTE));
    }

    [Test]
    public async Task OpeningMove_WhenAfterACountdownCommand_ShouldBeIgnored()
    {
        var (deck, keys) = await DeckAsync(first: LAB, third: LAB);
        var player = await PresentAsync(deck);
        await player.SetCountdownAsync(deck, "pause", keys[0]);

        var opened = await player.OpenAtAsync(deck, 3);

        Shown(opened).ShouldBe((keys[0], "paused", 5 * MINUTE));
    }

    [Test]
    public async Task GoLive_WhenTimersRanInARehearsal_ShouldStartThemAgain()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.SetCountdownAsync(deck, "clear", keys[1]);
        await presenter.UpdateAsync(deck, 1, 0);

        await GoLiveAsync(deck);
        var state = await presenter.UpdateAsync(deck, 2, 0);

        Shown(state).ShouldBe((keys[1], "running", 5 * MINUTE));
    }

    [Test]
    public async Task GoLive_WhenACountdownElsewhereHasTimeLeft_ShouldLetItGoOn()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.UpdateAsync(deck, 1, 0);
        Clock.Advance(TimeSpan.FromMinutes(1));

        await GoLiveAsync(deck);

        Shown(await StateAsync(deck)).ShouldBe((keys[1], "running", 4 * MINUTE));
    }

    // Its timer has run in this talk, so when the presenter comes back after it ran out it waits for Start (D8).
    [Test]
    public async Task GoLive_WhenTheCountdownThatGoesOnRunsOut_ShouldNotStartItAgain()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.UpdateAsync(deck, 1, 0);
        await GoLiveAsync(deck);
        Clock.Advance(TimeSpan.FromMinutes(6));
        await presenter.UpdateAsync(deck, 3, 0);

        var back = await presenter.UpdateAsync(deck, 2, 0);

        Shown(back).ShouldBe((keys[1], "ready", 5 * MINUTE));
    }

    [Test]
    public async Task GoLive_WhenTheCountdownOnScreenIsUp_ShouldNotRestartIt()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        Clock.Advance(TimeSpan.FromMinutes(6));

        await GoLiveAsync(deck);
        await presenter.UpdateAsync(deck, 1, 0);
        var back = await presenter.UpdateAsync(deck, 2, 0);

        Shown(back).ShouldBe((keys[1], "ready", 5 * MINUTE));
    }

    [Test]
    public async Task GoLive_WhenTheSlideOnScreenHasRun_ShouldKeepItUp()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        Clock.Advance(TimeSpan.FromMinutes(6));

        await GoLiveAsync(deck);

        Shown(await StateAsync(deck)).ShouldBe((keys[1], "running", 0L));
    }

    [TestCase(LAB, 6)]
    [TestCase(BREAK, 0)]
    public async Task GoLive_WhenACountdownElsewhereIsUpOrOnlyReady_ShouldEndIt(string timer, int minutes)
    {
        var (deck, _) = await DeckAsync(second: timer);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.UpdateAsync(deck, 1, 0);
        Clock.Advance(TimeSpan.FromMinutes(minutes));

        await GoLiveAsync(deck);

        Shown(await StateAsync(deck)).ShouldBeNull();
    }

    [Test]
    public async Task GoLive_WhenNothingToForget_ShouldChangeNothing()
    {
        var (deck, _) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);

        (await ChangeAsync(deck, presenter, () => GoLiveAsync(deck))).ShouldBe(NoChange);
    }

    [Test]
    public async Task GoLive_WhenAlreadyLive_ShouldChangeNothing()
    {
        var (deck, keys) = await DeckAsync(second: LAB, third: LAB);
        var presenter = await PresentAsync(deck);
        await GoLiveAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.SetCountdownAsync(deck, "clear", keys[1]);
        await presenter.UpdateAsync(deck, 3, 0);
        Clock.Advance(TimeSpan.FromMinutes(6));
        await presenter.SetCountdownAsync(deck, "pause", keys[2]);
        await StoreTimerAsync(deck, 1, null);

        (await ChangeAsync(deck, presenter, () => GoLiveAsync(deck))).ShouldBe(NoChange);
        var up = await StateAsync(deck);
        var used = await presenter.UpdateAsync(deck, 2, 0);

        Shown(up).ShouldBe((keys[2], "running", 0L));
        Shown(used).ShouldBe((keys[1], "ready", 5 * MINUTE));
    }

    [Test]
    public async Task StartAsync_WhenThePresentationExists_ShouldLeaveUsedTimersUsed()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.SetCountdownAsync(deck, "clear", keys[1]);
        await presenter.UpdateAsync(deck, 1, 0);

        await Registry.StartAsync(deck);
        var state = await presenter.UpdateAsync(deck, 2, 0);

        Shown(state).ShouldBe((keys[1], "ready", 5 * MINUTE));
    }

    [Test]
    public async Task Reset_WhenTheSlideWasDeletedMidRun_ShouldGoBackToTheLengthItWasGiven()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await presenter.SetCountdownAsync(deck, "add", keys[1]);
        await ToolAsync("delete_slide", new { deck, slide = 2 });

        var running = await presenter.UpdateAsync(deck, 1, 0);
        var reset = await presenter.SetCountdownAsync(deck, "reset", keys[1]);

        Shown(running).ShouldBe((keys[1], "running", 6 * MINUTE));
        Shown(reset).ShouldBe((keys[1], "ready", 5 * MINUTE));
        Limit(reset).ShouldBe(5 * MINUTE);
    }

    [Test]
    public async Task Update_WhenTheCountdownsSlideMoved_ShouldStillKnowIt()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        Clock.Advance(TimeSpan.FromMinutes(1));
        await ToolAsync("move_slide", new { deck, slide = 2, to = 3 });

        var state = await presenter.UpdateAsync(deck, 3, 0);

        Shown(state).ShouldBe((keys[1], "running", 4 * MINUTE));
    }

    [Test]
    public async Task Reset_WhenTheTimerChangedMidRun_ShouldTakeTheDecksTimerAsItIsNow()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await StoreTimerAsync(deck, 2, BREAK);

        var running = await presenter.UpdateAsync(deck, 2, 1);
        var reset = await presenter.SetCountdownAsync(deck, "reset", keys[1]);

        Shown(running).ShouldBe((keys[1], "running", 5 * MINUTE));
        Countdown(running)!.Value.GetProperty("label").GetString().ShouldBe("Lab 1");
        Shown(reset).ShouldBe((keys[1], "ready", 4 * MINUTE));
        var countdown = Countdown(reset)!.Value;
        (countdown.GetProperty("label").GetString(), countdown.GetProperty("chime").GetBoolean(), countdown.GetProperty("setMs").GetInt64())
            .ShouldBe(("Break", true, 4 * MINUTE));
    }

    [Test]
    public async Task Reset_WhenTheTimerWasRemovedMidRun_ShouldKeepTheCountdownAndItsLength()
    {
        var (deck, keys) = await DeckAsync(second: LAB);
        var presenter = await PresentAsync(deck);
        await presenter.UpdateAsync(deck, 2, 0);
        await StoreTimerAsync(deck, 2, null);

        var paused = await presenter.SetCountdownAsync(deck, "pause", keys[1]);
        var reset = await presenter.SetCountdownAsync(deck, "reset", keys[1]);
        var cleared = await presenter.SetCountdownAsync(deck, "clear", keys[1]);

        Shown(paused).ShouldBe((keys[1], "paused", 5 * MINUTE));
        Shown(reset).ShouldBe((keys[1], "ready", 5 * MINUTE));
        Countdown(reset)!.Value.GetProperty("label").GetString().ShouldBe("Lab 1");
        Shown(cleared).ShouldBeNull();
    }

    private async Task SetStepsAsync(string deck, int slide, int steps)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == slide - 1);
        row.Steps = steps;
        await db.SaveChangesAsync();
    }

    private async Task ToolAsync(string tool, object arguments)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (isError, json) = await agent.CallToolAsync(tool, arguments);
        isError.ShouldBeFalse(json.ToString());
    }
}
