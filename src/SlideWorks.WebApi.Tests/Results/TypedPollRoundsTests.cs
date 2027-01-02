using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The rounds of slide polls that took typed answers (SW-12 K2, K3), from rows seeded as the app stores them.
[TestFixture]
public class TypedPollRoundsTests : PollTestFixture
{
    private const int PAGE = 5;

    [Test]
    public async Task Read_WhenATypedCloudHas45Words_ShouldGiveAndCount40()
    {
        var poll = await SeedTypedAsync(PollAnswersForm.Cloud);
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        // 45 two-letter words, in two answers to keep each short of the 200 characters an answer may have.
        var words45 = Enumerable.Range(0, 45).Select(n => $"{(char)('a' + n / 26)}{(char)('a' + n % 26)}").ToList();
        await Rows.TextAsync(round.Id, "guest-mei", string.Join(' ', words45.Take(20)));
        await Rows.TextAsync(round.Id, "guest-arun", string.Join(' ', words45.Skip(20)));

        var items = await ReadAsync(poll);

        var words = items.ShouldHaveSingleItem().Rounds.ShouldHaveSingleItem().Round.Answers.ShouldBeOfType<RoundAnswers.WordList>();
        words.Words.Count.ShouldBe(40);
        (words.Total, words.Hidden).ShouldBe((40, 0));
    }

    [Test]
    public async Task Read_WhenARoundIsOpen_ShouldNumberTheFirstAnswersByWhenTheyCame()
    {
        var poll = await SeedTypedAsync(PollAnswersForm.Text);
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        for (var guest = 7; guest >= 1; guest--)
        {
            await Rows.TextAsync(round.Id, $"guest-{guest}", $"Answer from {guest}");
            Clock.Advance(TimeSpan.FromSeconds(1));
        }

        var items = await ReadAsync(poll);

        var read = items.ShouldHaveSingleItem().Rounds.ShouldHaveSingleItem().Round;
        (read.Open, read.Answered, read.Question).ShouldBe((true, 7, PollSeed.QUESTION));
        var texts = read.Answers.ShouldBeOfType<RoundAnswers.Texts>();
        texts.Answers.ShouldBe([.. Enumerable.Range(1, PAGE).Select(n => new TalkAnswer(n, $"Answer from {8 - n}"))]);
        texts.Total.ShouldBe(7);
    }

    [Test]
    public async Task Read_WhenARoundIsAChoice_ShouldLeaveItOut()
    {
        var poll = await SeedPollAsync();
        var choice = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(choice.Id, "guest-mei", 0);
        await Rows.CloseAsync(choice.Id, joinedAtClose: 1);
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = PollAnswersForm.Text });
        var typed = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);

        var items = await ReadAsync(poll);

        items.ShouldHaveSingleItem().Rounds.ShouldHaveSingleItem().Round.Id.ShouldBe(typed.Id.ToString());
    }

    // A round the room picked options in can reopen after its slide's form became text: the picks still count.
    [Test]
    public async Task Read_WhenARoundReopenedAsText_ShouldCountThePicksAsThePresenterDoes()
    {
        var poll = await SeedPollAsync();
        await MoveAsync(poll.DeckId, poll.OtherSlide);
        await MoveAsync(poll.DeckId, poll.Slide);
        var first = await ControlAsync(poll);
        await Rows.AnswerAsync(Guid.Parse(first.Round!), "guest-mei", 0);
        await MoveAsync(poll.DeckId, poll.OtherSlide);
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = PollAnswersForm.Text });
        await MoveAsync(poll.DeckId, poll.Slide);

        var shown = await ControlAsync(poll);
        var read = (await ReadAsync(poll)).ShouldHaveSingleItem().Rounds.ShouldHaveSingleItem().Round;

        (shown.Phase, shown.Answered, read.Open, read.Answered).ShouldBe((PollPhase.Open, 1, true, 1));
    }

    [Test]
    public async Task Read_WhenARoundClosedBeforeItKeptItsFormAndQuestion_ShouldTakeTheSlides()
    {
        var poll = await SeedTypedAsync(PollAnswersForm.Text);
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.TextAsync(round.Id, "guest-mei", "Small steps");
        await Rows.CloseAsync(round.Id, joinedAtClose: 1, asBefore: true);

        var items = await ReadAsync(poll);

        var item = items.ShouldHaveSingleItem();
        item.Edited.ShouldBeFalse();
        var read = item.Rounds.ShouldHaveSingleItem().Round;
        read.Question.ShouldBe(PollSeed.QUESTION);
        read.Answers.ShouldBeOfType<RoundAnswers.Texts>().Total.ShouldBe(1);
    }

    [TestCase("New question?", new[] { "Under 50 lines", "50 to 200 lines", "Over 200 lines" })]
    [TestCase(PollSeed.QUESTION, new[] { "50 to 200 lines", "Under 50 lines", "Over 200 lines" })]
    public async Task Read_WhenTheSlideChangedSinceTheRoundClosed_ShouldSayEdited(string question, string[] options)
    {
        var poll = await SeedTypedAsync(PollAnswersForm.Text);
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.CloseAsync(round.Id, joinedAtClose: 0);
        (await ReadAsync(poll)).ShouldHaveSingleItem().Edited.ShouldBeFalse();
        await Rows.LayoutAsync(poll.SlideId, "poll", System.Text.Json.JsonSerializer.Serialize(new { question, options }));

        var items = await ReadAsync(poll);

        var item = items.ShouldHaveSingleItem();
        item.Edited.ShouldBeTrue();
        item.Rounds.ShouldHaveSingleItem().Round.Question.ShouldBe(PollSeed.QUESTION);
    }

    [Test]
    public async Task Read_WhenAnswersCameAtTheSameTime_ShouldNumberThemByGuest()
    {
        var poll = await SeedTypedAsync(PollAnswersForm.Text);
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.TextAsync(round.Id, "guest-2", "Second");
        await Rows.TextAsync(round.Id, "guest-1", "First");

        var items = await ReadAsync(poll);

        var texts = items.ShouldHaveSingleItem().Rounds.ShouldHaveSingleItem().Round.Answers.ShouldBeOfType<RoundAnswers.Texts>();
        texts.Answers.ShouldBe([new TalkAnswer(1, "First"), new TalkAnswer(2, "Second")]);
    }

    [Test]
    public async Task Read_WhenTheRoundsSlideCameAfterTheSlidesWereRead_ShouldLeaveItForTheNextRead()
    {
        var poll = await SeedTypedAsync(PollAnswersForm.Text);
        await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        (await ReadAsync(poll)).ShouldHaveSingleItem();

        var items = await ReadAsync(poll, without: poll.SlideId);

        items.ShouldBeEmpty();
    }

    private async Task<SeededPoll> SeedTypedAsync(PollAnswersForm form)
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = form });
        return poll;
    }

    private async Task<PollControlView> ControlAsync(SeededPoll poll)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<PollReader>().ControlAsync(poll.DeckId, poll.Slide))!;
    }

    // without: a slide the slides read missed, as one added to a running talk can be.
    private async Task<IReadOnlyList<ResultItem>> ReadAsync(SeededPoll poll, Guid? without = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var slides = await scope.ServiceProvider.GetRequiredService<ResultSlides>().ReadAsync(poll.DeckId);
        var forms = await scope.ServiceProvider.GetRequiredService<PollForms>().ReadAsync(poll.SessionId, CancellationToken.None);
        var talk = new ResultTalk(poll.DeckId, poll.SessionId, true, [.. slides.Where(s => s.Id != without)], forms);
        return await scope.ServiceProvider.GetRequiredService<TypedPollRounds>().ReadAsync(talk, PAGE, CancellationToken.None);
    }
}
