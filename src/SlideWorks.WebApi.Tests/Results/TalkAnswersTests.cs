using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// A round's typed answers a page at a time (SW-12 K4): an open text's wall and a poll round that took texts, carrying on
// from the first answers the results give.
[TestFixture]
[CancelAfter(60000)]
public class TalkAnswersTests : PollTestFixture
{
    private const int TEXT_SLIDE = 2;
    private const int CLOUD_SLIDE = 3;
    private const int MANY = 250;
    private const int CARD = 5;
    private const int PAGE = 100;
    private const string NOT_FOUND = "Answers not found";

    private static readonly int[] _hidden = [3, 100, 101];

    private QuickPollSeed Quick => new(Factory.Services);

    [Test]
    public async Task Page_WhenReadToTheEnd_ShouldGiveEveryAnswerOnce()
    {
        var talk = await GoLiveAsync();
        var wall = await OpenAsync(talk, TEXT_SLIDE, "response");
        for (var n = 1; n <= MANY; n++)
        {
            await Quick.EntryAsync(wall, $"guest-{n}", $"Answer {n}", hidden: _hidden.Contains(n));
        }

        var card = await CardAsync(talk.DeckId, talk.SessionId, wall);
        var pages = await ToTheEndAsync(talk.DeckId, wall, after: card[^1].Number);

        var expected = Enumerable.Range(1, MANY).Except(_hidden).Select(n => new TalkAnswer(n, $"Answer {n}")).ToList();
        card.Concat(pages.SelectMany(p => p.Answers)).ShouldBe(expected);
        pages.Select(p => p.Total).ShouldAllBe(total => total == MANY - _hidden.Length);
        pages.Select(p => p.Answers.Count).ShouldBe([100, 100, 42]);
        pages.Select(p => p.Next).ShouldBe([card[^1].Number + 102, card[^1].Number + 202, null]);
    }

    // Every answer has the same time, so only the guest id orders them, and the ties run over every page.
    [Test]
    public async Task Page_WhenTypedAnswersHaveEqualTimes_ShouldCarryOnFromTheCard()
    {
        var poll = await SeedTypedAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        for (var n = 0; n < MANY; n++)
        {
            // Seeded out of the ids' order: 97 and 250 share no factor, so every guest comes once.
            var guest = n * 97 % MANY;
            await Rows.TextAsync(round.Id, $"guest-{guest:000}", $"Answer {guest}");
        }
        await Rows.CloseAsync(round.Id, joinedAtClose: MANY);
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default);

        var card = await CardAsync(poll.DeckId, poll.SessionId, round.Id);
        var pages = await ToTheEndAsync(poll.DeckId, round.Id, after: card[^1].Number);

        card.Concat(pages.SelectMany(p => p.Answers))
            .ShouldBe([.. Enumerable.Range(0, MANY).Select(guest => new TalkAnswer(guest + 1, $"Answer {guest}"))]);
        pages.Select(p => p.Total).ShouldAllBe(total => total == MANY);
        pages.Select(p => p.Next).ShouldBe([105, 205, null]);
    }

    [Test]
    public async Task Page_WhenAnAnswerIsHiddenBetweenPages_ShouldSkipNoOther()
    {
        var talk = await GoLiveAsync();
        var wall = await OpenAsync(talk, TEXT_SLIDE, "response");
        var entries = new List<Guid>();
        for (var n = 1; n <= 8; n++)
        {
            entries.Add((await Quick.EntryAsync(wall, $"guest-{n}", $"Answer {n}")).Id);
        }
        var first = await PageAsync(talk.DeckId, wall, 0, take: 4);
        await HideAsync(entries[1]);

        var second = await PageAsync(talk.DeckId, wall, first.Next!.Value, take: 4);

        first.Answers.Select(a => a.Number).ShouldBe([1, 2, 3, 4]);
        second.Answers.Select(a => a.Number).ShouldBe([5, 6, 7, 8]);
        (second.Total, second.Next).ShouldBe((7, null));
    }

    [TestCase(0, 10, new[] { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 }, null)]
    [TestCase(5, 5, new[] { 6, 7, 8, 9, 10 }, null)]
    [TestCase(4, 5, new[] { 5, 6, 7, 8, 9 }, 9)]
    [TestCase(10, 5, new int[0], null)]
    [TestCase(99, 5, new int[0], null)]
    public async Task Page_WhenItReachesTheEnd_ShouldSayThereIsNoNext(int after, int take, int[] numbers, int? next)
    {
        var poll = await SeedTypedAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        for (var n = 1; n <= 10; n++)
        {
            await Rows.TextAsync(round.Id, $"guest-{n:00}", $"Answer {n}");
        }

        var page = await PageAsync(poll.DeckId, round.Id, after, take);

        page.Answers.Select(a => a.Number).ShouldBe(numbers);
        (page.Total, page.Next).ShouldBe((10, next));
    }

    [Test]
    public async Task Page_WhenTheRoundIsAQuickShortText_ShouldGiveItsAnswers()
    {
        var talk = await GoLiveAsync();
        var quick = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, TEXT_SLIDE, QuickPreset.Text, "Any doubts?");
        var round = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(round.Id, "guest-mei", "Something rude", hidden: true);
        await Quick.EntryAsync(round.Id, "guest-arun", "None");

        var page = await PageAsync(talk.DeckId, round.Id);

        page.Answers.ShouldBe([new TalkAnswer(2, "None")]);
        (page.Total, page.Next).ShouldBe((1, null));
    }

    [Test]
    public async Task Page_WhenTheSlideWasDeleted_ShouldStillGiveItsAnswers()
    {
        var talk = await GoLiveAsync();
        var wall = await OpenAsync(talk, TEXT_SLIDE, "response");
        await Quick.EntryAsync(wall, "guest-mei", "Faster builds");
        await Quick.CloseOpenRoundAsync(wall);
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam))
        {
            await SlideCalls.OkAsync(agent, "delete_slide", new { deck = talk.DeckId, slide = TEXT_SLIDE });
        }

        var page = await PageAsync(talk.DeckId, wall);

        page.Answers.ShouldBe([new TalkAnswer(1, "Faster builds")]);
    }

    [Test]
    public async Task Page_WhenTheRoundIsAnotherDecks_ShouldBeNotFound()
    {
        var mine = await GoLiveAsync();
        var theirs = await GoLiveAsync();
        var wall = await OpenAsync(theirs, TEXT_SLIDE, "response");
        await Quick.EntryAsync(wall, "guest-mei", "Faster builds");
        var poll = await SeedTypedAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.TextAsync(round.Id, "guest-mei", "Small steps");
        (await PageAsync(theirs.DeckId, wall)).Total.ShouldBe(1);
        (await PageAsync(poll.DeckId, round.Id)).Total.ShouldBe(1);

        (await RefusalAsync(mine.DeckId, wall)).ShouldBe(NOT_FOUND);
        (await RefusalAsync(mine.DeckId, round.Id)).ShouldBe(NOT_FOUND);
        (await RefusalAsync(mine.DeckId, Guid.NewGuid())).ShouldBe(NOT_FOUND);
    }

    [Test]
    public async Task Page_WhenTheRoundIsNotTyped_ShouldBeNotFound()
    {
        var talk = await GoLiveAsync();
        var cloud = await OpenAsync(talk, CLOUD_SLIDE, "response");
        await Quick.EntryAsync(cloud, "guest-mei", "calm");
        var quickCloud = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, TEXT_SLIDE, QuickPreset.Cloud);
        var quickCloudRound = await Quick.OpenRoundAsync(quickCloud.Id);
        await Quick.EntryAsync(quickCloudRound.Id, "guest-mei", "calm");
        (await RefusalAsync(talk.DeckId, cloud)).ShouldBe(NOT_FOUND);
        (await RefusalAsync(talk.DeckId, quickCloudRound.Id)).ShouldBe(NOT_FOUND);
        // A talk has one quick poll at a time.
        await Quick.DismissAsync(quickCloud.Id);
        var quickChoice = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, CLOUD_SLIDE);
        var quickChoiceRound = await Quick.RoundAsync(quickChoice.Id);
        await Rows.AnswerAsync(quickChoiceRound.Id, "guest-mei", 0);
        (await RefusalAsync(talk.DeckId, quickChoiceRound.Id)).ShouldBe(NOT_FOUND);

        var poll = await SeedPollAsync();
        var choice = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(choice.Id, "guest-mei", 0);
        (await RefusalAsync(poll.DeckId, choice.Id)).ShouldBe(NOT_FOUND);
        await Rows.CloseAsync(choice.Id, joinedAtClose: 1);
        (await RefusalAsync(poll.DeckId, choice.Id)).ShouldBe(NOT_FOUND);

        var typedCloud = await SeedTypedAsync(PollAnswersForm.Cloud);
        var words = await Rows.RoundAsync(typedCloud.SlideId, typedCloud.SessionId);
        await Rows.TextAsync(words.Id, "guest-mei", "Small steps");
        (await RefusalAsync(typedCloud.DeckId, words.Id)).ShouldBe(NOT_FOUND);

        var quiz = await SeedPollAsync();
        var quizzes = new QuizRowSeed(Factory.Services);
        await quizzes.QuizAsync(quiz.SlideId);
        var question = await quizzes.OpenAsync(await quizzes.RunAsync(quiz.SlideId, quiz.SessionId), question: 1);
        await quizzes.AnswerAsync(question.Id, "guest-mei", pick: 0, elapsedMs: 100);
        (await RefusalAsync(quiz.DeckId, question.Id)).ShouldBe(NOT_FOUND);
    }

    [Test]
    public async Task Page_WhenTheRoundIsADraft_ShouldBeNotFound()
    {
        var talk = await GoLiveAsync();
        var wall = await OpenAsync(talk, TEXT_SLIDE, "response");
        await Quick.EntryAsync(wall, "guest-mei", "Faster builds");
        var opened = await PageAsync(talk.DeckId, wall);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.OpenRounds.SingleAsync(r => r.Id == wall)).OpenedAt = null;
            await db.SaveChangesAsync();
        }

        var refusal = await RefusalAsync(talk.DeckId, wall);

        opened.Total.ShouldBe(1);
        refusal.ShouldBe(NOT_FOUND);
    }

    [Test]
    public async Task Raw_WhenAPageIsRead_ShouldHoldNoGuestId()
    {
        var talk = await GoLiveAsync();
        var wall = await OpenAsync(talk, TEXT_SLIDE, "response");
        await Quick.EntryAsync(wall, "guest-mei", "Faster builds");
        var poll = await SeedTypedAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.TextAsync(round.Id, "guest-arun", "Small steps");

        foreach (var (deck, id, answer) in new[] { (talk.DeckId, wall, "Faster builds"), (poll.DeckId, round.Id, "Small steps") })
        {
            using var response = await Client.GetAsync($"/api/decks/{deck}/results/rounds/{id}/answers");
            var body = await response.Content.ReadAsStringAsync();

            response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
            body.ShouldContain(answer);
            body.ShouldNotContain("guest-");
        }
    }

    private async Task<SeededPoll> SeedTypedAsync(PollAnswersForm form = PollAnswersForm.Text)
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = form });
        return poll;
    }

    // A deck of a quote, an open text and a word cloud, taken live by its owner.
    private async Task<Talk> GoLiveAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deckId, "Small batches ship sooner");
        await DeckSeed.AddSlideAsync(agent, deckId, "open-text", JsonSerializer.Serialize(new { question = "What would help?" }));
        await DeckSeed.AddSlideAsync(agent, deckId, "word-cloud", JsonSerializer.Serialize(new { question = "How do you feel?" }));
        using var response = await Client.PostAsync($"/api/decks/{deckId}/live", null);
        response.EnsureSuccessStatusCode();
        using var live = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return new Talk(deckId, Guid.Parse(live.RootElement.GetProperty("sessionId").GetString()!));
    }

    // Opens the slide's round through the presenter's route and gives its id, which no view of it names.
    private async Task<Guid> OpenAsync(Talk talk, int slide, string route)
    {
        using var response = await Client.PostAsync($"/api/decks/{talk.DeckId}/slides/{slide}/{route}/open", null);
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await (
            from round in db.OpenRounds
            join open in db.OpenResponses on round.OpenResponseId equals open.Id
            join asking in db.Slides on open.SlideId equals (Guid?)asking.Id
            where asking.DeckId == talk.DeckId && asking.Position == slide - 1 && round.ClosedAt == null
            select round.Id).SingleAsync();
    }

    private async Task HideAsync(Guid entry)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.OpenEntries.SingleAsync(e => e.Id == entry)).HiddenAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
        await db.SaveChangesAsync();
    }

    private async Task<AnswerPage> PageAsync(string deckId, Guid round, int after = 0, int take = PAGE)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ITalkAnswers>().PageAsync(deckId, round, after, take, CancellationToken.None);
    }

    // What the round is refused with.
    private async Task<string> RefusalAsync(string deckId, Guid round)
        => (await Should.ThrowAsync<NotFoundException>(() => PageAsync(deckId, round))).Message;

    // Every page from after to the last.
    private async Task<IReadOnlyList<AnswerPage>> ToTheEndAsync(string deckId, Guid round, int after)
    {
        var pages = new List<AnswerPage>();
        int? next = after;
        while (next is { } from)
        {
            pages.Add(await PageAsync(deckId, round, from));
            next = pages[^1].Next;
            pages.Count.ShouldBeLessThan(10);
        }
        return pages;
    }

    // The first answers the results give for the round, as the page's card has them.
    private async Task<IReadOnlyList<TalkAnswer>> CardAsync(string deckId, Guid sessionId, Guid round)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var slides = await scope.ServiceProvider.GetRequiredService<ResultSlides>().ReadAsync(deckId);
        var forms = await scope.ServiceProvider.GetRequiredService<PollForms>().ReadAsync(sessionId, CancellationToken.None);
        var talk = new ResultTalk(deckId, sessionId, true, slides, forms);
        var items = await scope.ServiceProvider.GetRequiredService<IOpenTalkResults>().ReadAsync(talk, CARD, CancellationToken.None);
        var read = items.SelectMany(i => i.Rounds).Single(r => r.Round.Id == round.ToString()).Round;
        return read.Answers.ShouldBeOfType<RoundAnswers.Texts>().Answers;
    }

    private sealed record Talk(string DeckId, Guid SessionId);
}
