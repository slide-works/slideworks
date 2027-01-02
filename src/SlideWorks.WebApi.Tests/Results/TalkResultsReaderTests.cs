using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The composer (SW-12 K4): how the sources' items become one talk, from hand-made items, and what each source is given.
[TestFixture]
public class TalkResultsReaderTests : PollTestFixture
{
    private static readonly DateTimeOffset _start = new(2027, 1, 2, 9, 0, 0, TimeSpan.Zero);
    private readonly FakeTalkSource _polls = new();
    private readonly FakeTalkSource _open = new();

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.AddSingleton<IPollTalkResults>(_polls).AddSingleton<IOpenTalkResults>(_open);

    [TestCase(false)]
    [TestCase(true)]
    public void Compose_WhenASlideHasRoundsFromTwoSources_ShouldJoinThem(bool newestIsEdited)
    {
        var older = Item("slide", 2, edited: !newestIsEdited, rounds: [Round("c", 3), Round("a", 1)]);
        var newer = Item("slide", 2, edited: newestIsEdited, rounds: [Round("d", 4), Round("b", 2)]);

        var question = TalkResultsReader.Compose(newestIsEdited ? [newer, older] : [older, newer]).ShouldHaveSingleItem();

        question.Rounds.Select(r => (r.Id, r.Number)).ShouldBe([("a", 1), ("b", 2), ("c", 3), ("d", 4)]);
        question.Edited.ShouldBe(newestIsEdited);
        (question.Id, question.Slide, question.SlideId).ShouldBe(("slide", 2, "slide"));
    }

    [Test]
    public void Compose_WhenTwoRoundsOpenedAtOnce_ShouldNumberThemById()
    {
        var question = TalkResultsReader.Compose([Item("slide", 1, Round("b", 1)), Item("slide", 1, Round("a", 1))]).Single();

        question.Rounds.Select(r => (r.Id, r.Number)).ShouldBe([("a", 1), ("b", 2)]);
    }

    [Test]
    public void Compose_WhenQuestionsAreGiven_ShouldOrderThemBySlide()
    {
        ResultItem[] items =
        [
            Item("qa", null, Round("1", 5)),
            Item("deleted", null, Round("2", 2), deleted: true),
            Item("quick-late", 2, Round("3", 4), quick: true),
            Item("slide-ten", 10, Round("4", 1)),
            Item("slide-two", 2, Round("5", 9)),
            Item("quick-early", 2, Round("6", 3), quick: true),
            Item("quick-b", 3, Round("7", 6), quick: true),
            Item("quick-a", 3, Round("8", 6), quick: true),
            Item("also-at-2", null, Round("9", 2), deleted: true),
        ];

        var questions = TalkResultsReader.Compose(items);

        questions.Select(q => q.Id).ShouldBe(
            ["slide-two", "quick-early", "quick-late", "quick-a", "quick-b", "slide-ten", "also-at-2", "deleted", "qa"]);
    }

    [Test]
    public async Task Read_WhenAFormChangesBetweenSources_ShouldGiveBothTheSameForms()
    {
        var poll = await SeedPollAsync("Which?", ["A", "B"]);
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(round.Id, "guest-1", 0);
        await Rows.CloseAsync(round.Id, joinedAtClose: 1);
        _polls.Answer(poll.SessionId, async () =>
        {
            await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = PollAnswersForm.Text });
            await Rows.ReopenAsync(round.Id);
            return [];
        });

        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ITalkResults>().ReadAsync(poll.DeckId, poll.SessionId, 5, CancellationToken.None);
        var now = await scope.ServiceProvider.GetRequiredService<PollForms>().ReadAsync(poll.SessionId, CancellationToken.None);

        now[round.Id].ShouldBe(PollAnswersForm.Text);
        _polls.GivenFor(poll.SessionId).Forms[round.Id].ShouldBe(PollAnswersForm.Choice);
        _open.GivenFor(poll.SessionId).Forms.ShouldBeSameAs(_polls.GivenFor(poll.SessionId).Forms);
    }

    private static ResultItem Item(string id, int? slide, ResultRound[] rounds, bool quick = false, bool deleted = false, bool edited = false)
        => new(id, quick, slide, slide == null ? null : id, deleted, edited, rounds);

    private static ResultItem Item(string id, int? slide, ResultRound round, bool quick = false, bool deleted = false)
        => Item(id, slide, [round], quick, deleted);

    private static ResultRound Round(string id, int minute)
        => new(_start.AddMinutes(minute), new TalkRound(id, 0, "poll", "Which?", false, 0, new RoundAnswers.Choices([])));
}
