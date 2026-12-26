using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Polls;

// Setting the time limit of a poll or question slide through the agent tools: poll.limit on add_slide and add_slides, and
// limit on update_poll, where 0 removes it.
[TestFixture]
public class PollLimitSettingTests : PollTestFixture
{
    private const string OUT_OF_RANGE_ON_ADD = "poll.limit: must be 5 to 600 seconds";

    private const string OUT_OF_RANGE_ON_UPDATE = "limit: must be 5 to 600 seconds, or 0 for no limit";

    private const string POLL_SLOTS = """{ "question": "Which part should we cut?", "options": ["The intro", "The demo"] }""";

    private const string SCALES_SLOTS = """{ "question": "How sure are you?", "statements": ["We ship small changes", "We review fast"] }""";

    [Test]
    public async Task AddSlide_WhenLimitIsFour_ShouldBeRefusedByName()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var error = await SlideCalls.ErrorAsync(agent, "add_slide", Add(deck, "poll", POLL_SLOTS, """{ "limit": 4 }"""));

        error.ShouldBe(OUT_OF_RANGE_ON_ADD);
        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [TestCase("601")]
    [TestCase("0")]
    [TestCase("30.5")]
    [TestCase("\"30\"")]
    [TestCase("null")]
    public async Task AddSlide_WhenLimitIsNotInRange_ShouldBeRefused(string limit)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var error = await SlideCalls.ErrorAsync(agent, "add_slide", Add(deck, "poll", POLL_SLOTS, $$"""{ "limit": {{limit}} }"""));

        error.ShouldBe(OUT_OF_RANGE_ON_ADD);
        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [TestCase("poll", POLL_SLOTS, 5)]
    [TestCase("poll", POLL_SLOTS, 600)]
    [TestCase("scales", SCALES_SLOTS, 60)]
    public async Task AddSlide_WhenLimitIsInRange_ShouldReturnIt(string layout, string slots, int limit)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var added = await SlideCalls.OkAsync(agent, "add_slide", Add(deck, layout, slots, $$"""{ "limit": {{limit}} }"""));

        added.GetProperty("poll").GetProperty("limit").GetInt32().ShouldBe(limit);
    }

    [Test]
    public async Task AddSlides_WhenOneLimitIsOutOfRange_ShouldStoreTheOthers()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse(POLL_SLOTS);

        var added = await SlideCalls.OkAsync(agent, "add_slides", new
        {
            deck,
            slides = new object[]
            {
                new { layout = "poll", slots = slots.RootElement, poll = new { limit = 30 } },
                new { layout = "poll", slots = slots.RootElement, poll = new { limit = 601 } },
            },
        });

        var results = added.GetProperty("slides").EnumerateArray().ToList();
        results[0].GetProperty("ok").GetBoolean().ShouldBeTrue();
        results[1].GetProperty("error").GetString().ShouldBe(OUT_OF_RANGE_ON_ADD);
        (await SlideCalls.SlidesAsync(agent, deck)).Count.ShouldBe(1);
    }

    [Test]
    public async Task UpdatePoll_WhenLimitIsZero_ShouldRemoveIt()
    {
        var poll = await SeedPollAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var set = await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = 60 });
        var kept = await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, results = "afterClose" });

        var removed = await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = 0 });

        set.GetProperty("limit").GetInt32().ShouldBe(60);
        kept.GetProperty("limit").GetInt32().ShouldBe(60);
        removed.GetProperty("results").GetString().ShouldBe("afterClose");
        removed.TryGetProperty("limit", out _).ShouldBeFalse();
        (await LimitOfAsync(poll)).ShouldBeNull();
    }

    [TestCase(4)]
    [TestCase(601)]
    [TestCase(-1)]
    public async Task UpdatePoll_WhenLimitIsOutOfRange_ShouldRefuseAndKeepTheOldOne(int limit)
    {
        var poll = await SeedPollAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = 60 });

        var error = await SlideCalls.ErrorAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit });

        error.ShouldBe(OUT_OF_RANGE_ON_UPDATE);
        (await LimitOfAsync(poll)).ShouldBe(60);
    }

    [TestCase("30.5")]
    [TestCase("\"30\"")]
    public async Task UpdatePoll_WhenLimitIsNotAWholeNumber_ShouldRefuseAndKeepTheOldOne(string limit)
    {
        var poll = await SeedPollAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = 60 });
        using var value = JsonDocument.Parse(limit);

        var error = await SlideCalls.ErrorAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = value.RootElement });

        error.ShouldBe("limit: must be a whole number");
        (await LimitOfAsync(poll)).ShouldBe(60);
    }

    [Test]
    public async Task UpdatePoll_WhenLimitIsNull_ShouldKeepTheOldOne()
    {
        var poll = await SeedPollAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = 60 });

        var result = await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = (int?)null, opens = "manual" });

        result.GetProperty("limit").GetInt32().ShouldBe(60);
        (await LimitOfAsync(poll)).ShouldBe(60);
    }

    [Test]
    public async Task UpdatePoll_WhenTheSlideIsAQuestion_ShouldSetAndRefuseTheLimit()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "scales", SCALES_SLOTS);

        var set = await SlideCalls.OkAsync(agent, "update_poll", new { deck, slide = 1, limit = 90 });
        var error = await SlideCalls.ErrorAsync(agent, "update_poll", new { deck, slide = 1, limit = 601 });

        set.GetProperty("limit").GetInt32().ShouldBe(90);
        error.ShouldBe(OUT_OF_RANGE_ON_UPDATE);
    }

    [Test]
    public async Task UpdatePoll_WhenARoundIsOpen_ShouldCountFromTheNext()
    {
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.LimitAsync(round.Id, 60_000, Factory.Services.GetRequiredService<TimeProvider>().GetUtcNow().AddMinutes(1));
        var before = await RoundAsync(round.Id);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var result = await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = 30 });

        result.GetProperty("limit").GetInt32().ShouldBe(30);
        (await LimitOfAsync(poll)).ShouldBe(30);
        var after = await RoundAsync(round.Id);
        after.LimitMs.ShouldBe(60_000);
        after.ClosesAt.ShouldBe(before.ClosesAt);
    }

    [Test]
    public async Task UpdatePoll_WhenARoundIsOpenAndMoreThanTheLimitIsGiven_ShouldRefuse()
    {
        var poll = await SeedPollAsync();
        await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var error = await SlideCalls.ErrorAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = 30, results = "afterClose" });

        error.ShouldStartWith("poll_open:");
        (await LimitOfAsync(poll)).ShouldBeNull();
    }

    [Test]
    public async Task ChangeLayout_ShouldKeepTheLimit()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var added = await SlideCalls.OkAsync(agent, "add_slide", Add(deck, "poll", POLL_SLOTS, """{ "limit": 45 }"""));

        var question = await SlideCalls.UpdateAsync(agent, deck, 1, added.GetProperty("revision").GetInt64(), SCALES_SLOTS, "scales");
        var asQuestion = await SlideCalls.OkAsync(agent, "update_poll", new { deck, slide = 1, opens = "manual" });
        await SlideCalls.UpdateAsync(agent, deck, 1, question.GetProperty("revision").GetInt64(), POLL_SLOTS, "poll");
        var asPoll = await SlideCalls.OkAsync(agent, "update_poll", new { deck, slide = 1, opens = "manual" });

        asQuestion.GetProperty("limit").GetInt32().ShouldBe(45);
        asPoll.GetProperty("limit").GetInt32().ShouldBe(45);
    }

    [Test]
    public async Task GuestPoll_WhenTheSlideHasALimit_ShouldNotCarryTheSetting()
    {
        var poll = await SeedPollAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await SlideCalls.OkAsync(agent, "update_poll", new { deck = poll.DeckId, slide = poll.Slide, limit = 60 });
        await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await RefreshAudienceAsync(poll.DeckId);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", poll.Code);

        using var response = await guest.GetPollAsync(poll.Code);
        var body = await response.Content.ReadAsStringAsync();

        body.ShouldContain(PollSeed.QUESTION);
        body.ShouldNotContain("limit", Case.Insensitive);
    }

    private static object Add(string deck, string layout, string slotsJson, string pollJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        using var poll = JsonDocument.Parse(pollJson);
        return new { deck, layout, slots = slots.RootElement.Clone(), poll = poll.RootElement.Clone() };
    }

    private async Task<PollRound> RoundAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.AsNoTracking().SingleAsync(r => r.Id == roundId);
    }

    private async Task<int?> LimitOfAsync(SeededPoll poll)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<PollRows>().SettingsAsync(poll.SlideId))!.Limit;
    }
}
