using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// Keeping quick word clouds and short texts (SW-619 C9, C10, C11): Save as slide, the deck page's card and get_poll_results.
[TestFixture]
[CancelAfter(60000)]
public class QuickOpenResultsTests : QuickPollKeepingFixture
{
    [Test]
    public async Task Save_WhenAWordCloudIsKept_ShouldAddAWordCloudSlide()
    {
        var (saved, slides) = await SaveAfterTheTalkAsync(QuickPreset.Cloud);

        saved.ShouldBe(("slide", 2));
        slides.ShouldBe(["quote", $"word-cloud {QUESTION}", $"poll {PollSeed.QUESTION}"]);
    }

    [Test]
    public async Task Save_WhenAShortTextIsKept_ShouldAddAnOpenTextSlide()
    {
        var (saved, slides) = await SaveAfterTheTalkAsync(QuickPreset.Text);

        saved.ShouldBe(("slide", 2));
        slides.ShouldBe(["quote", $"open-text {QUESTION}", $"poll {PollSeed.QUESTION}"]);
    }

    [TestCase(QuickPreset.Cloud, "word-cloud")]
    [TestCase(QuickPreset.Text, "open-text")]
    public async Task Save_WhenTheTalkIsStillLive_ShouldAddTheSlideAtItsEnd(QuickPreset preset, string layout)
    {
        var deck = await LiveDeckAsync();
        var quick = await SentAsync(deck, preset, "Curious");

        var item = await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        item.GetProperty("saved").GetString().ShouldBe("waiting");
        (await DeckAsync(deck.DeckId)).Count.ShouldBe(2);

        await EndTalkAsync(deck.DeckId);

        (await DeckAsync(deck.DeckId))[1].ShouldBe($"{layout} {QUESTION}");
    }

    [Test]
    public async Task Save_WhenARoundIsOpen_ShouldRefuseAsWrongPhase()
    {
        var deck = await LiveDeckAsync();
        var quick = await SentAsync(deck, QuickPreset.Cloud, "Curious");
        await Quick.OpenRoundAsync(quick.Id);

        (await RefusalAsync(await SaveAsync(deck.DeckId, quick.Id))).ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
    }

    [Test]
    public async Task Save_WhenNobodySentAnything_ShouldRefuseAsNoAnswers()
    {
        var deck = await LiveDeckAsync();
        var quick = await SentAsync(deck, QuickPreset.Text);

        (await RefusalAsync(await SaveAsync(deck.DeckId, quick.Id))).ShouldBe((HttpStatusCode.Conflict, "no_answers"));
    }

    [Test]
    public async Task List_WhenAWordCloudWasAsked_ShouldSayHowManyWords()
    {
        var deck = await LiveDeckAsync();
        // Two different words from three guests: the cloud has two words.
        await SentAsync(deck, QuickPreset.Cloud, "Curious", "curious", "Unsure");
        await SentAsync(deck, QuickPreset.Cloud, "Excited");
        await SentAsync(deck, QuickPreset.Text, "Too slow", "Too slow");
        await SentAsync(deck, QuickPreset.Text, "Nothing");
        await SentAsync(deck, QuickPreset.Cloud);
        await EndTalkAsync(deck.DeckId);

        var items = (await ListAsync(deck.DeckId)).GetProperty("polls").EnumerateArray().ToList();

        items.Select(i => (i.GetProperty("preset").GetString(), i.GetProperty("answered").GetInt32(), i.GetProperty("summary").GetString()))
            .ShouldBe([("cloud", 3, "2 words"), ("cloud", 1, "1 word"), ("text", 2, "2 answers"), ("text", 1, "1 answer")]);
    }

    [TestCase(QuickPreset.Cloud, "0 words")]
    [TestCase(QuickPreset.Text, "0 answers")]
    public async Task List_WhenEveryEntryWasHidden_ShouldStillKeepThePoll(QuickPreset preset, string summary)
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, preset, QUESTION);
        var round = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(round.Id, "guest-0", "Rude", hidden: true);
        await Quick.CloseOpenRoundAsync(round.Id);
        await EndTalkAsync(deck.DeckId);

        var item = (await ListAsync(deck.DeckId)).GetProperty("polls")[0];

        (item.GetProperty("answered").GetInt32(), item.GetProperty("summary").GetString()).ShouldBe((0, summary));
        var read = (await ResultsAsync(deck.DeckId)).GetProperty("quickPolls")[0].GetProperty("rounds")[0];
        read.GetProperty(preset == QuickPreset.Cloud ? "words" : "answers").GetArrayLength().ShouldBe(0);
        (await SaveAsync(deck.DeckId, quick.Id)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task GetPollResults_WhenAWordIsHidden_ShouldLeaveItOut()
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, QuickPreset.Cloud, QUESTION);
        var round = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(round.Id, "guest-0", "Curious");
        await Quick.EntryAsync(round.Id, "guest-1", "Curious");
        await Quick.EntryAsync(round.Id, "guest-1", "Unsure", position: 1);
        await Quick.EntryAsync(round.Id, "guest-2", "Rude", hidden: true);
        await Quick.CloseOpenRoundAsync(round.Id);

        var result = await ResultsAsync(deck.DeckId);

        var poll = result.GetProperty("quickPolls")[0];
        poll.GetProperty("options").GetArrayLength().ShouldBe(0);
        var read = poll.GetProperty("rounds")[0];
        read.EnumerateObject().Select(p => p.Name).ShouldBe(["number", "open", "answered", "joined", "words"]);
        read.GetProperty("answered").GetInt32().ShouldBe(2);
        read.GetProperty("words").EnumerateArray().Select(w => (w.GetProperty("text").GetString(), w.GetProperty("count").GetInt32()))
            .ShouldBe([("Curious", 2), ("Unsure", 1)]);
        result.GetRawText().ShouldNotContain("guest-");
    }

    [Test]
    public async Task GetPollResults_WhenThereAreMoreThan200Answers_ShouldGiveTheFirst200ThatAreShown()
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, QuickPreset.Text, QUESTION);
        var round = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(round.Id, "guest-hidden", "Rude", hidden: true);
        for (var i = 0; i < 201; i++)
        {
            await Quick.EntryAsync(round.Id, $"guest-{i}", $"Answer {i}");
        }

        var read = (await ResultsAsync(deck.DeckId)).GetProperty("quickPolls");

        // Kept only once a closed round has an entry.
        read.GetArrayLength().ShouldBe(0);
        await Quick.CloseOpenRoundAsync(round.Id);
        var closed = (await ResultsAsync(deck.DeckId)).GetProperty("quickPolls")[0].GetProperty("rounds")[0];
        closed.EnumerateObject().Select(p => p.Name).ShouldBe(["number", "open", "answered", "joined", "answers", "total"]);
        closed.GetProperty("total").GetInt32().ShouldBe(201);
        closed.GetProperty("answers").EnumerateArray().Select(a => a.GetString())
            .ShouldBe(Enumerable.Range(0, 200).Select(i => $"Answer {i}"));
    }

    [Test]
    public async Task GetPollResults_WhenAnswersAreStoredOutOfOrder_ShouldGiveThemAsTheyArrived()
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, QuickPreset.Text, QUESTION);
        var round = await Quick.OpenRoundAsync(quick.Id);
        foreach (var (text, arrival) in new[] { ("Third", 3), ("First", 1), ("Second", 2) })
        {
            var entry = await Quick.EntryAsync(round.Id, $"guest-{arrival}", text);
            await using var scope = Factory.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.OpenEntries.Where(e => e.Id == entry.Id).ExecuteUpdateAsync(set => set.SetProperty(e => e.Arrival, arrival));
        }
        await Quick.CloseOpenRoundAsync(round.Id);

        var read = (await ResultsAsync(deck.DeckId)).GetProperty("quickPolls")[0].GetProperty("rounds")[0];

        read.GetProperty("answers").EnumerateArray().Select(a => a.GetString()).ShouldBe(["First", "Second", "Third"]);
    }

    [Test]
    public async Task GetPollResults_WhenASecondRoundIsOpen_ShouldCountWhoHadJoinedForEachRound()
    {
        var deck = await LiveDeckAsync();
        await JoinAsync(deck, "guest-0");
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, QuickPreset.Cloud, QUESTION);
        var first = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(first.Id, "guest-0", "Curious");
        await Quick.CloseOpenRoundAsync(first.Id);
        Clock.Advance(TimeSpan.FromSeconds(1));
        await JoinAsync(deck, "guest-1");
        await Quick.OpenRoundAsync(quick.Id);

        var rounds = (await ResultsAsync(deck.DeckId)).GetProperty("quickPolls")[0].GetProperty("rounds").EnumerateArray().ToList();

        rounds.Select(r => (r.GetProperty("number").GetInt32(), r.GetProperty("open").GetBoolean(), r.GetProperty("joined").GetInt32()))
            .ShouldBe([(1, false, 1), (2, true, 2)]);
    }

    // joined means the same for both kinds: who was connected at the close, or is connected now.
    [Test]
    public async Task GetPollResults_WhenAGuestLeavesBeforeTheClose_ShouldCountThePollAndTheWordCloudAlike()
    {
        var deck = await LiveDeckAsync();
        await JoinAsync(deck, "guest-0");
        await JoinAsync(deck, "guest-1");
        await JoinAsync(deck, "guest-2");
        var poll = await StartedAsync(deck, "yesNo");
        await AnswerAsync((await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem().Id, 1);
        await LeaveAsync("guest-2");
        (await ActAsync(deck.DeckId, poll, "close")).EnsureSuccessStatusCode();
        var cloud = await StartedAsync(deck, "cloud");
        var first = await OpenRoundIdAsync(cloud);
        await Quick.EntryAsync(first, "guest-0", "Curious");
        (await ActAsync(deck.DeckId, cloud, "close")).EnsureSuccessStatusCode();
        (await ActAsync(deck.DeckId, cloud, "round")).EnsureSuccessStatusCode();

        var before = await JoinedPerRoundAsync(deck.DeckId);
        await LeaveAsync("guest-1");
        var after = await JoinedPerRoundAsync(deck.DeckId);

        before.ShouldBe([("yesNo", false, 2), ("cloud", false, 2), ("cloud", true, 2)]);
        after.ShouldBe([("yesNo", false, 2), ("cloud", false, 2), ("cloud", true, 1)]);
    }

    // The card's items and get_poll_results' answers as the samples under quickOpen have them.
    [TestCase(QuickPreset.Cloud, "cloud", new[] { "Curious", "Curious", "Unsure" })]
    [TestCase(QuickPreset.Text, "text", new[] { "The setup time", "Nothing at all" })]
    public async Task Reads_WhenATalkAskedForWordsOrTexts_ShouldMatchTheirSamples(QuickPreset preset, string name, string[] sent)
    {
        var deck = await LiveDeckAsync();
        for (var i = 0; i < sent.Length; i++)
        {
            await JoinAsync(deck, $"guest-{i}");
        }
        var quick = await SentAsync(deck, preset, sent);
        await EndTalkAsync(deck.DeckId);
        var samples = JsonNode.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "quick-polls.json")))!["quickOpen"]!;

        var item = JsonNode.Parse((await ListAsync(deck.DeckId)).GetProperty("polls")[0].GetRawText())!;
        var results = JsonNode.Parse((await ResultsAsync(deck.DeckId)).GetRawText())!;

        var expectedItem = samples["items"]![name]!;
        expectedItem["id"] = quick.Id.ToString();
        expectedItem["askedOn"] = SLIDE;
        JsonNode.DeepEquals(item, expectedItem).ShouldBeTrue(item.ToJsonString());
        var expected = samples["results"]![name]!;
        var poll = expected["quickPolls"]![0]!;
        poll["id"] = quick.Id.ToString();
        poll["askedOn"] = SLIDE;
        poll["startedAt"] = results["quickPolls"]![0]!["startedAt"]!.DeepClone();
        JsonNode.DeepEquals(results, expected).ShouldBeTrue(results.ToJsonString());
    }

    // Saved once the talk is over: where the item says the slide is, and the deck.
    private async Task<((string?, int) Saved, IReadOnlyList<string> Slides)> SaveAfterTheTalkAsync(QuickPreset preset)
    {
        var deck = await LiveDeckAsync();
        var quick = await SentAsync(deck, preset, "Curious");
        await EndTalkAsync(deck.DeckId);

        var item = await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        return ((item.GetProperty("saved").GetString(), item.GetProperty("savedSlide").GetInt32()), await DeckAsync(deck.DeckId));
    }

    // A closed and dismissed quick word cloud or short text, one guest for each text sent.
    private async Task<QuickPoll> SentAsync(SeededPoll deck, QuickPreset preset, params string[] texts)
    {
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, preset, QUESTION);
        var round = await Quick.OpenRoundAsync(quick.Id);
        for (var i = 0; i < texts.Length; i++)
        {
            await Quick.EntryAsync(round.Id, $"guest-{i}", texts[i]);
        }
        await Quick.CloseOpenRoundAsync(round.Id);
        await Quick.DismissAsync(quick.Id);
        Clock.Advance(TimeSpan.FromSeconds(1));
        return quick;
    }

    // Joins as a guest's connection does, so the roster counts them and the join is stored.
    // The seat has no socket behind it, so it is placed in its language group here: a publish that tried to would wait on
    // the Redis backplane for a connection nobody has.
    private async Task JoinAsync(SeededPoll deck, string guestId)
    {
        var roster = Factory.Services.GetRequiredService<IAudienceRoster>();
        await roster.JoinAsync(deck.DeckId, deck.SessionId.ToString(), guestId, $"connection-{guestId}");
        await roster.PlaceAsync($"connection-{guestId}", "en", deck.DeckId);
    }

    private Task LeaveAsync(string guestId)
        => Factory.Services.GetRequiredService<IAudienceRoster>().LeaveAsync($"connection-{guestId}");

    private async Task<Guid> StartedAsync(SeededPoll deck, string preset)
    {
        var response = await StartAsync(deck.DeckId, new { slide = SLIDE, preset });
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        var view = JsonDocument.Parse(body).RootElement;
        var asked = view.TryGetProperty("open", out var open) ? open : view.GetProperty("poll");
        return Guid.Parse(asked.GetProperty("quick").GetProperty("id").GetString()!);
    }

    private async Task<Guid> OpenRoundIdAsync(Guid quickId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.OpenRounds
            .Where(r => db.OpenResponses.Any(o => o.Id == r.OpenResponseId && o.QuickPollId == quickId) && r.ClosedAt == null)
            .Select(r => r.Id)
            .SingleAsync();
    }

    private async Task<IReadOnlyList<(string?, bool, int)>> JoinedPerRoundAsync(string deckId)
        => [.. (await ResultsAsync(deckId)).GetProperty("quickPolls").EnumerateArray().SelectMany(p => p.GetProperty("rounds").EnumerateArray()
            .Select(r => (p.GetProperty("preset").GetString(), r.GetProperty("open").GetBoolean(), r.GetProperty("joined").GetInt32())))];

    private async Task<JsonElement> ResultsAsync(string deckId)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = deckId });
    }
}
