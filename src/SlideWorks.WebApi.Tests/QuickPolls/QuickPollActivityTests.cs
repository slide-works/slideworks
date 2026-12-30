using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// What a guest's phone gets of a quick poll (SW-619 C4), read as the join page reads it (GET /api/join/{code}, composed by
// the audience feed). The quick poll is asked on the deck's first slide (PollSeed's quote); the second is its poll slide.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollActivityTests : PollTestFixture
{
    private QuickPollSeed Quick => new(Factory.Services);

    [Test]
    public async Task Activity_WhenThePresenterIsOnTheAskedSlide_ShouldCarryTheQuickPoll()
    {
        var (seeded, _, round) = await OpenAsync(QuickPreset.YesNoNotSure);

        var activity = await ActivityAsync(seeded);

        PollActivityKeys.Of(activity).ShouldBe([.. PollActivityKeys.All, "quick"], ignoreOrder: true);
        activity.GetProperty("round").GetString().ShouldBe(round);
        activity.GetProperty("number").GetInt32().ShouldBe(1);
        activity.GetProperty("phase").GetString().ShouldBe("open");
        activity.GetProperty("question").GetString().ShouldBe("");
        activity.GetProperty("options").EnumerateArray().Select(o => o.GetString()).ShouldBe(["Yes", "No", "Not sure"]);
        activity.GetProperty("pick").GetString().ShouldBe("one");
        activity.GetProperty("results").GetString().ShouldBe("live");
        activity.GetProperty("roomSeesCounts").GetBoolean().ShouldBeTrue();
        activity.GetProperty("correct").ValueKind.ShouldBe(JsonValueKind.Null);
        activity.GetProperty("quick").GetProperty("preset").GetString().ShouldBe("yesNoNotSure");
        activity.GetProperty("quick").GetProperty("typed").GetBoolean().ShouldBeFalse();
    }

    [TestCase(QuickPreset.Rating)]
    [TestCase(QuickPreset.Number)]
    public async Task Activity_WhenThePresetIsAQuestion_ShouldCarryWhatItAsks(QuickPreset preset)
    {
        var (seeded, _, _) = await OpenAsync(preset);

        var activity = await ActivityAsync(seeded);

        activity.GetProperty("quick").GetProperty("preset").GetString().ShouldBe(preset == QuickPreset.Rating ? "rating" : "number");
        activity.GetProperty("ask").ValueKind.ShouldBe(JsonValueKind.Object);
        activity.GetProperty("roomSeesCounts").GetBoolean().ShouldBe(preset == QuickPreset.Rating);
    }

    [Test]
    public async Task Activity_WhenTextsAreTyped_ShouldShowThemAsTypedInEveryLanguage()
    {
        var seeded = await SeedPollAsync();
        Presentations.Set(SettablePresentations.At(seeded.DeckId, seeded.OtherSlide));
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, QuickPreset.Abcd, "Which one?", ["Red", "", "Green", ""]);
        await Quick.RoundAsync(quick.Id);
        await using var scope = Factory.Services.CreateAsyncScope();

        var activity = await scope.ServiceProvider.GetRequiredService<IAudienceActivity>().ForSessionAsync(seeded.DeckId, seeded.SessionId, "th");

        activity.ShouldNotBeNull();
        activity.Question.ShouldBe("Which one?");
        activity.Options.ShouldBe(["Red", "B", "Green", "D"]);
        activity.Quick.ShouldNotBeNull();
        activity.Quick.Typed.ShouldBeTrue();
    }

    [Test]
    public async Task Activity_WhenThePresenterIsOnAnotherSlide_ShouldBeNone()
    {
        var (seeded, _, _) = await OpenAsync(QuickPreset.YesNo);
        (await ActivityAsync(seeded)).ValueKind.ShouldBe(JsonValueKind.Object);
        var third = await ThirdSlideAsync(seeded);
        Presentations.Set(SettablePresentations.At(seeded.DeckId, third));

        var activity = await ActivityAsync(seeded);

        activity.ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Activity_WhenTheRoundIsClosed_ShouldBeClosed()
    {
        var (seeded, _, round) = await OpenAsync(QuickPreset.YesNo);
        await Quick.CloseAsync(Guid.Parse(round));

        var activity = await ActivityAsync(seeded);

        activity.GetProperty("phase").GetString().ShouldBe("closed");
        activity.GetProperty("round").GetString().ShouldBe(round);
    }

    [Test]
    public async Task Activity_WhenNoRoundHasOpened_ShouldBeNone()
    {
        var seeded = await SeedPollAsync();
        Presentations.Set(SettablePresentations.At(seeded.DeckId, seeded.OtherSlide));
        await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide);

        var activity = await ActivityAsync(seeded);

        activity.ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Activity_WhenDismissed_ShouldBeNone()
    {
        var (seeded, quick, _) = await OpenAsync(QuickPreset.YesNo);
        (await ActivityAsync(seeded)).ValueKind.ShouldBe(JsonValueKind.Object);
        await Quick.DismissAsync(quick.Id);

        var activity = await ActivityAsync(seeded);

        activity.ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Activity_WhenTheAskedOnSlideHasMoved_ShouldFollowIt()
    {
        var (seeded, _, round) = await OpenAsync(QuickPreset.YesNo);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var (isError, moved) = await agent.CallToolAsync("move_slide", new { deck = seeded.DeckId, slide = 1, to = 2 });
        isError.ShouldBeFalse(moved.ToString());
        Presentations.Set(SettablePresentations.At(seeded.DeckId, 2));

        var activity = await ActivityAsync(seeded);

        activity.GetProperty("round").GetString().ShouldBe(round);
    }

    // A slide after the poll slide, with nothing of its own to answer.
    private async Task<int> ThirdSlideAsync(SeededPoll seeded)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var added = await Decks.DeckSeed.AddSlideAsync(agent, seeded.DeckId, "quote", JsonSerializer.Serialize(new { quote = "Ask early", attribution = "Sam Rivera" }));
        return added.GetProperty("slide").GetInt32();
    }

    private async Task<(SeededPoll Seeded, QuickPoll Quick, string Round)> OpenAsync(QuickPreset preset)
    {
        var seeded = await SeedPollAsync();
        Presentations.Set(SettablePresentations.At(seeded.DeckId, seeded.OtherSlide));
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, preset);
        var round = await Quick.RoundAsync(quick.Id);
        return (seeded, quick, round.Id.ToString());
    }

    private async Task<JsonElement> ActivityAsync(SeededPoll seeded)
    {
        await RefreshAudienceAsync(seeded.DeckId);
        var body = await Client.GetFromJsonAsync<JsonElement>($"/api/join/{seeded.Code}");
        return body.GetProperty("state").GetProperty("activity");
    }
}
