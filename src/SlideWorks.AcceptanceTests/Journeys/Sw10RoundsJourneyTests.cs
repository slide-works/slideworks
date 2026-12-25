using System.Text.Json;
using ModelContextProtocol.Client;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;
using static SlideWorks.AcceptanceTests.Journeys.Sw10RowsJourneyTests;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-10's rounds across visits, on the same talk as Sw10RowsJourneyTests.
public class Sw10RoundsJourneyTests : AcceptanceTest
{
    private const string QUESTION_TEXT = "Where is the team today?";
    private static readonly string[] STATEMENTS = ["We know our goal", "We can say no"];

    // Criteria: while the presenter is on another slide, an agent changes a scale from 5 steps to 7. Coming back starts
    // round 2 with no answers, on the big screen, the panel and both phones, which offer the seven steps with nothing
    // chosen. Round 1 stays in the history, with what it ran with.
    [Test]
    public async Task Question_WhenStepsChangeBetweenVisits_ShouldStartANewRound()
    {
        var talk = await PresentAsync(Page, Context, "Rounds", "scales", new { question = QUESTION_TEXT, statements = STATEMENTS });
        await using var firstContext = await OpenPhoneContextAsync(Browser);
        var first = await JoinAsync(firstContext, talk);
        await using var secondContext = await OpenPhoneContextAsync(Browser);
        var second = await JoinAsync(secondContext, talk);
        var scales = new ScalesSlideBody(talk.Audience.Slide(QUESTION));
        var firstInput = new GuestScalesInput(first.Page);
        var secondInput = new GuestScalesInput(second.Page);
        await MoveToAsync(talk, "ArrowRight", QUESTION);
        await Expect(talk.Screen.Slide.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });

        foreach (var (phone, input, score) in new[] { (first, firstInput, 4), (second, secondInput, 2) })
        {
            await Expect(input.Score(0, score)).ToBeEnabledAsync(new() { Timeout = PUSH_TIMEOUT });
            await input.Score(0, score).ClickAsync();
            await input.Score(1, score).ClickAsync();
            await phone.Card.Send.ClickAsync();
            await Expect(phone.Card.Sent).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        }
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("2 answers", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.Value(0)).ToHaveTextAsync("3.0");
        await Expect(scales.Drawing(0)).ToHaveCountAsync(1);
        await Expect(firstInput.Score(0, 7)).ToHaveCountAsync(0);
        await Expect(talk.Screen.Slide.Round).ToHaveCountAsync(0);

        await MoveToAsync(talk, "ArrowRight", SLIDES);
        await Expect(talk.Panel.Empty).ToHaveCountAsync(1);
        await Expect(first.Guest.ActivityWaiting).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(second.Guest.ActivityWaiting).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });

        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        // Leaving the slide closes the round apart from what the phones show, and the edit is refused while it is open.
        var roundOpen = await Eventually.ReadAsync(
            async () => (await RoundsAsync(agent, talk)).ShouldHaveSingleItem().GetProperty("open").GetBoolean(),
            open => !open);
        roundOpen.ShouldBeFalse("round 1 should close once the presenter has left the slide");
        var deck = await AgentSeed.CallAsync(agent, "get_deck", new() { ["deck"] = talk.DeckId });
        var revision = deck.GetProperty("slides")[QUESTION - 1].GetProperty("revision").GetInt64();
        await AgentSeed.CallAsync(agent, "update_slide", new()
        {
            ["deck"] = talk.DeckId,
            ["slide"] = QUESTION,
            ["revision"] = revision,
            ["slots"] = new { question = QUESTION_TEXT, statements = STATEMENTS, max = 7 },
        });
        // The audience window has read the edit: its hidden slide says seven steps.
        await Expect(talk.Screen.Kicker).ToHaveTextAsync("Scales · 1 to 7", new() { Timeout = PUSH_TIMEOUT });

        await MoveToAsync(talk, "ArrowLeft", QUESTION);

        await Expect(talk.Panel.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Panel.Round).ToHaveTextAsync("round 2");
        await Expect(talk.Panel.History).ToContainTextAsync("Round 1: 2 answers");
        await Expect(talk.Screen.Slide.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.Round).ToHaveTextAsync("Round 2", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("0 answers");
        await Expect(talk.Screen.Slide.Value(0)).ToHaveTextAsync("");
        await Expect(scales.Drawing(0)).ToHaveCountAsync(0);
        foreach (var (phone, input) in new[] { (first, firstInput), (second, secondInput) })
        {
            await Expect(phone.Card.Round).ToHaveTextAsync("Round 2", new() { Timeout = PUSH_TIMEOUT });
            await Expect(phone.Card.Kind).ToHaveTextAsync("Scales · 1 to 7");
            await Expect(input.Score(0, 7)).ToBeEnabledAsync(new() { Timeout = PUSH_TIMEOUT });
            await Expect(phone.Card.Progress).ToHaveTextAsync("0 of 2 rated");
            for (var score = 1; score <= 7; score++)
            {
                await Expect(input.Score(0, score)).Not.ToBeCheckedAsync();
            }
            await Expect(phone.Card.Sent).ToHaveCountAsync(0);
        }

        // The new round takes the new top step, and only it counts.
        await firstInput.Score(0, 7).ClickAsync();
        await firstInput.Score(1, 7).ClickAsync();
        await first.Card.Send.ClickAsync();
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.Value(0)).ToHaveTextAsync("7.0");
        await Expect(firstInput.Room(0)).ToHaveTextAsync("Room 7.0", new() { Timeout = PUSH_TIMEOUT });

        var rounds = await RoundsAsync(agent, talk);
        rounds.Select(r => (r.GetProperty("number").GetInt32(), r.GetProperty("answered").GetInt32(), r.GetProperty("settings").GetProperty("max").GetInt32()))
            .ShouldBe([(1, 2, 5), (2, 1, 7)]);
    }

    // The question's rounds in this talk, as an agent reads them.
    private static async Task<List<JsonElement>> RoundsAsync(McpClient agent, Talk talk)
    {
        var results = await AgentSeed.CallAsync(agent, "get_poll_results", new() { ["deck"] = talk.DeckId, ["slide"] = QUESTION });
        return results.GetProperty("sessions").EnumerateArray().ShouldHaveSingleItem().GetProperty("rounds").EnumerateArray().ToList();
    }
}
