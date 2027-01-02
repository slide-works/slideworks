using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// Word clouds, open texts and typed poll answers as the results give them (SW-12 K2, K4): rounds opened through the
// presenter's routes, words and answers seeded as the app stores them.
[TestFixture]
[CancelAfter(30000)]
public class OpenTalkResultsTests : PollTestFixture
{
    private const int CLOUD_SLIDE = 2;
    private const int TEXT_SLIDE = 3;
    private const string CLOUD_QUESTION = "How do you feel?";
    private const string TEXT_QUESTION = "What would help?";
    private const int PAGE = 5;

    private QuickPollSeed Quick => new(Factory.Services);

    [Test]
    public async Task Talk_WhenThePresenterHidAnswers_ShouldLeaveThemOutAndCountThem()
    {
        var talk = await GoLiveAsync();
        var cloud = await OpenAsync(talk, CLOUD_SLIDE);
        await Quick.EntryAsync(cloud, "guest-mei", "calm");
        await Quick.EntryAsync(cloud, "guest-arun", "Calm");
        await Quick.EntryAsync(cloud, "guest-ploy", "rude", hidden: true);
        var text = await OpenAsync(talk, TEXT_SLIDE);
        await Quick.EntryAsync(text, "guest-mei", "Shorter meetings");
        await Quick.EntryAsync(text, "guest-arun", "Something rude", hidden: true);
        await Quick.EntryAsync(text, "guest-ploy", "Faster builds");

        var items = await ReadAsync(talk);

        var words = Round(items, talk.CloudId);
        words.Type.ShouldBe("wordCloud");
        words.Question.ShouldBe(CLOUD_QUESTION);
        words.Open.ShouldBeTrue();
        words.Answered.ShouldBe(2);
        var list = words.Answers.ShouldBeOfType<RoundAnswers.WordList>();
        list.Words.ShouldBe([new PollWord("calm", 2)]);
        (list.Total, list.Hidden).ShouldBe((1, 1));
        var wall = Round(items, talk.TextId);
        wall.Type.ShouldBe("openText");
        wall.Question.ShouldBe(TEXT_QUESTION);
        wall.Answered.ShouldBe(3);
        var texts = wall.Answers.ShouldBeOfType<RoundAnswers.Texts>();
        texts.Answers.ShouldBe([new TalkAnswer(1, "Shorter meetings"), new TalkAnswer(3, "Faster builds")]);
        (texts.Total, texts.Hidden).ShouldBe((2, 1));
    }

    [TestCase(PollAnswersForm.Text)]
    [TestCase(PollAnswersForm.Cloud)]
    public async Task Talk_WhenAPollTookTypedAnswers_ShouldGiveTextsOrWords(PollAnswersForm form)
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = form });
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.TextAsync(round.Id, "guest-mei", "Small steps");
        await Rows.CloseAsync(round.Id, joinedAtClose: 1);

        var typed = await ReadAsync(poll.DeckId, poll.SessionId);
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default);
        var changedBack = await ReadAsync(poll.DeckId, poll.SessionId);

        foreach (var items in new[] { typed, changedBack })
        {
            var read = Round(items, poll.SlideId.ToString());
            (read.Type, read.Question, read.Answered, read.Open).ShouldBe(("poll", PollSeed.QUESTION, 1, false));
            if (form == PollAnswersForm.Text)
            {
                read.Answers.ShouldBeOfType<RoundAnswers.Texts>().Answers.ShouldBe([new TalkAnswer(1, "Small steps")]);
            }
            else
            {
                read.Answers.ShouldBeOfType<RoundAnswers.WordList>().Words.ShouldBe([new PollWord("small", 1), new PollWord("steps", 1)]);
            }
        }
    }

    [Test]
    public async Task Raw_WhenAnswersAreRead_ShouldHoldNoGuestId()
    {
        var talk = await GoLiveAsync();
        var cloud = await OpenAsync(talk, CLOUD_SLIDE);
        await Quick.EntryAsync(cloud, "guest-mei", "calm");
        var text = await OpenAsync(talk, TEXT_SLIDE);
        await Quick.EntryAsync(text, "guest-arun", "Faster builds");
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = PollAnswersForm.Text });
        var typed = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.TextAsync(typed.Id, "guest-ploy", "Small steps");
        IReadOnlyList<ResultItem> items = [.. await ReadAsync(talk), .. await ReadAsync(poll.DeckId, poll.SessionId)];

        var json = JsonSerializer.Serialize(items, Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions);

        json.ShouldContain("calm");
        json.ShouldContain("Faster builds");
        json.ShouldContain("Small steps");
        json.ShouldNotContain("guest-");
    }

    [Test]
    public async Task Talk_WhenEveryWordOfAQuickCloudIsHidden_ShouldListItWithNothing()
    {
        var talk = await GoLiveAsync();
        var quick = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, CLOUD_SLIDE, QuickPreset.Cloud, "One word?");
        var round = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(round.Id, "guest-mei", "rude", hidden: true);

        var items = await ReadAsync(talk);

        var item = items.Single(i => i.Id == quick.Id.ToString());
        (item.Quick, item.Slide, item.SlideId, item.Deleted, item.Edited).ShouldBe((true, CLOUD_SLIDE, talk.CloudId, false, false));
        var read = item.Rounds.ShouldHaveSingleItem().Round;
        (read.Type, read.Question, read.Answered).ShouldBe(("wordCloud", "One word?", 0));
        var list = read.Answers.ShouldBeOfType<RoundAnswers.WordList>();
        list.Words.ShouldBeEmpty();
        (list.Total, list.Hidden).ShouldBe((0, 1));
    }

    [Test]
    public async Task Talk_WhenAQuickShortTextWasAsked_ShouldCountOnlyGuestsWithAnAnswerShown()
    {
        var talk = await GoLiveAsync();
        var quick = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, TEXT_SLIDE, QuickPreset.Text, "Any doubts?");
        var round = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(round.Id, "guest-mei", "None");
        await Quick.EntryAsync(round.Id, "guest-arun", "Something rude", hidden: true);
        await Quick.CloseOpenRoundAsync(round.Id);

        var items = await ReadAsync(talk);

        var read = Round(items, quick.Id.ToString());
        (read.Type, read.Answered, read.Open).ShouldBe(("openText", 1, false));
        var texts = read.Answers.ShouldBeOfType<RoundAnswers.Texts>();
        (texts.Total, texts.Hidden).ShouldBe((1, 1));
    }

    [Test]
    public async Task Talk_WhenNobodyAnswered_ShouldListTheSlidesQuestionAndNotTheQuickPoll()
    {
        var talk = await GoLiveAsync();
        await OpenAsync(talk, CLOUD_SLIDE);
        var quick = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, TEXT_SLIDE, QuickPreset.Text);
        await Quick.OpenRoundAsync(quick.Id);

        var items = await ReadAsync(talk);

        items.ShouldHaveSingleItem().Id.ShouldBe(talk.CloudId);
    }

    [Test]
    public async Task Talk_WhenEveryOpenTextAnswerIsHidden_ShouldStillCountWhoAnswered()
    {
        var talk = await GoLiveAsync();
        var text = await OpenAsync(talk, TEXT_SLIDE);
        await Quick.EntryAsync(text, "guest-mei", "Something rude", hidden: true);

        var items = await ReadAsync(talk);

        var read = Round(items, talk.TextId);
        read.Answered.ShouldBe(1);
        var texts = read.Answers.ShouldBeOfType<RoundAnswers.Texts>();
        texts.Answers.ShouldBeEmpty();
        (texts.Total, texts.Hidden).ShouldBe((0, 1));
    }

    [Test]
    public async Task Talk_WhenWordsDifferOnlyByCase_ShouldCountThemAsOne()
    {
        var talk = await GoLiveAsync();
        var cloud = await OpenAsync(talk, CLOUD_SLIDE);
        await Quick.EntryAsync(cloud, "guest-mei", "Calm");
        await Quick.EntryAsync(cloud, "guest-arun", "CALM");

        var items = await ReadAsync(talk);

        Round(items, talk.CloudId).Answers.ShouldBeOfType<RoundAnswers.WordList>().Words.ShouldBe([new PollWord("Calm", 2)]);
    }

    [Test]
    public async Task Talk_WhenThereAreMoreAnswersThanAsked_ShouldGiveTheFirstAndCountAll()
    {
        var talk = await GoLiveAsync();
        var text = await OpenAsync(talk, TEXT_SLIDE);
        for (var guest = 1; guest <= 7; guest++)
        {
            await Quick.EntryAsync(text, $"guest-{guest}", $"Answer {guest}");
        }

        var items = await ReadAsync(talk);

        var texts = Round(items, talk.TextId).Answers.ShouldBeOfType<RoundAnswers.Texts>();
        texts.Answers.Select(a => a.Number).ShouldBe([1, 2, 3, 4, 5]);
        texts.Total.ShouldBe(7);
    }

    [Test]
    public async Task Talk_WhenTheSlideWasDeleted_ShouldKeepItsRoundsWithoutANumber()
    {
        var talk = await GoLiveAsync();
        var cloud = await OpenAsync(talk, CLOUD_SLIDE);
        await Quick.EntryAsync(cloud, "guest-mei", "calm");
        await Quick.CloseOpenRoundAsync(cloud);
        var quick = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, CLOUD_SLIDE, QuickPreset.Text);
        var asked = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(asked.Id, "guest-mei", "None");
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam))
        {
            await SlideCalls.OkAsync(agent, "delete_slide", new { deck = talk.DeckId, slide = CLOUD_SLIDE });
        }

        var items = await ReadAsync(talk);

        var slide = items.Single(i => i.Id == talk.CloudId);
        (slide.Slide, slide.SlideId, slide.Deleted, slide.Edited).ShouldBe(((int?)null, (string?)null, true, false));
        slide.Rounds.ShouldHaveSingleItem().Round.Question.ShouldBe(CLOUD_QUESTION);
        var asOn = items.Single(i => i.Id == quick.Id.ToString());
        (asOn.Slide, asOn.SlideId, asOn.Deleted).ShouldBe(((int?)CLOUD_SLIDE, (string?)null, false));
    }

    [Test]
    public async Task Talk_WhenAQuickPollsSlideCameAfterTheSlidesWereRead_ShouldGiveTheNumberItWasAskedOn()
    {
        var talk = await GoLiveAsync();
        var quick = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, CLOUD_SLIDE, QuickPreset.Text);
        var round = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(round.Id, "guest-mei", "None");

        var items = await ReadAsync(talk.DeckId, talk.SessionId, without: Guid.Parse(talk.CloudId));

        var item = items.ShouldHaveSingleItem();
        (item.Id, item.Slide, item.SlideId, item.Deleted).ShouldBe((quick.Id.ToString(), CLOUD_SLIDE, (string?)null, false));
    }

    [Test]
    public async Task Talk_WhenTheSlideWasRewordedAfterItsRound_ShouldSayEditedAndKeepTheRoundsQuestion()
    {
        var talk = await GoLiveAsync();
        var cloud = await OpenAsync(talk, CLOUD_SLIDE);
        await Rows.LayoutAsync(Guid.Parse(talk.CloudId), "word-cloud", """{"question":"And now?"}""");
        var whileOpen = (await ReadAsync(talk)).Single();
        await Quick.CloseOpenRoundAsync(cloud);

        var closed = (await ReadAsync(talk)).Single();

        whileOpen.Edited.ShouldBeFalse();
        closed.Edited.ShouldBeTrue();
        closed.Rounds.ShouldHaveSingleItem().Round.Question.ShouldBe(CLOUD_QUESTION);
    }

    [Test]
    public async Task Talk_WhenASlideRanATypedPollAndThenAWordCloud_ShouldGiveOneQuestion()
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = PollAnswersForm.Text });
        var typed = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.TextAsync(typed.Id, "guest-mei", "Small steps");
        await Rows.CloseAsync(typed.Id, joinedAtClose: 1);
        await Rows.LayoutAsync(poll.SlideId, "word-cloud", JsonSerializer.Serialize(new { question = PollSeed.QUESTION }));
        Clock.Advance(TimeSpan.FromSeconds(1));
        var cloud = await OpenAsync(poll.DeckId, poll.Slide);
        await Quick.CloseOpenRoundAsync(cloud);

        var items = await ReadAsync(poll.DeckId, poll.SessionId);

        var item = items.ShouldHaveSingleItem();
        item.Rounds.Select(r => r.Round.Type).ShouldBe(["poll", "wordCloud"]);
        item.Edited.ShouldBeFalse();
    }

    private static TalkRound Round(IReadOnlyList<ResultItem> items, string id)
        => items.Single(i => i.Id == id).Rounds.ShouldHaveSingleItem().Round;

    // A deck of a quote, a word cloud and an open text, taken live by its owner.
    private async Task<Talk> GoLiveAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deckId, "Small batches ship sooner");
        await DeckSeed.AddSlideAsync(agent, deckId, "word-cloud", JsonSerializer.Serialize(new { question = CLOUD_QUESTION }));
        await DeckSeed.AddSlideAsync(agent, deckId, "open-text", JsonSerializer.Serialize(new { question = TEXT_QUESTION }));
        using var response = await Client.PostAsync($"/api/decks/{deckId}/live", null);
        response.EnsureSuccessStatusCode();
        using var live = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var sessionId = Guid.Parse(live.RootElement.GetProperty("sessionId").GetString()!);
        await using var scope = Factory.Services.CreateAsyncScope();
        var slides = await scope.ServiceProvider.GetRequiredService<ResultSlides>().ReadAsync(deckId);
        return new Talk(deckId, sessionId, slides[CLOUD_SLIDE - 1].Id.ToString(), slides[TEXT_SLIDE - 1].Id.ToString());
    }

    private Task<Guid> OpenAsync(Talk talk, int slide) => OpenAsync(talk.DeckId, slide);

    // Opens the slide's round through the presenter's route and gives its id, which no view of it names.
    private async Task<Guid> OpenAsync(string deckId, int slide)
    {
        using var response = await Client.PostAsync($"/api/decks/{deckId}/slides/{slide}/response/open", null);
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await (
            from round in db.OpenRounds
            join open in db.OpenResponses on round.OpenResponseId equals open.Id
            join asking in db.Slides on open.SlideId equals (Guid?)asking.Id
            where asking.DeckId == deckId && asking.Position == slide - 1 && round.ClosedAt == null
            select round.Id).SingleAsync();
    }

    private Task<IReadOnlyList<ResultItem>> ReadAsync(Talk talk) => ReadAsync(talk.DeckId, talk.SessionId);

    // As the composer calls the source (K4). without: a slide the slides read missed, as one added to a running talk can be.
    private async Task<IReadOnlyList<ResultItem>> ReadAsync(string deckId, Guid sessionId, Guid? without = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var slides = await scope.ServiceProvider.GetRequiredService<ResultSlides>().ReadAsync(deckId);
        var forms = await scope.ServiceProvider.GetRequiredService<PollForms>().ReadAsync(sessionId, CancellationToken.None);
        var talk = new ResultTalk(deckId, sessionId, true, [.. slides.Where(s => s.Id != without)], forms);
        return await scope.ServiceProvider.GetRequiredService<IOpenTalkResults>().ReadAsync(talk, PAGE, CancellationToken.None);
    }

    private sealed record Talk(string DeckId, Guid SessionId, string CloudId, string TextId);
}
