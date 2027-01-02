using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The talk's Q&A as the results give it (SW-12 K2, K4), from rows written by QaRowSeed.
[TestFixture]
public class QaTalkResultsTests : QaTestFixture
{
    private readonly CommandHook _commands = new();

    protected override void ConfigureQaServices(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_commands));

    [Test]
    public async Task Talk_WhenTheRoomAsked_ShouldOrderQuestionsByVotes()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "First", "Second", "Third");
        await QaRowSeed.QuestionAsync(qa.RoundId, "Done", QuestionState.Answered);
        await QaRowSeed.VoteAsync(qa.RoundId, "guest-a", 3, 4);
        await QaRowSeed.VoteAsync(qa.RoundId, "guest-b", 3);

        var item = (await ReadAsync(qa)).Single();

        (item.Id, item.Quick, item.Slide, item.SlideId, item.Deleted, item.Edited)
            .ShouldBe(("qa", false, qa.QaSlide, qa.QaSlideId.ToString(), false, false));
        var round = item.Rounds.ShouldHaveSingleItem().Round;
        (round.Id, round.Number, round.Type, round.Question, round.Open, round.Answered)
            .ShouldBe((qa.RoundId.ToString(), 0, "qa", QaSeed.TITLE, true, 4));
        Asked(item).Items.ShouldBe(
        [
            new RoundAnswers.AskedItem("Third", 2, false),
            new RoundAnswers.AskedItem("Done", 1, true),
            new RoundAnswers.AskedItem("First", 0, false),
            new RoundAnswers.AskedItem("Second", 0, false),
        ]);
    }

    [Test]
    public async Task Talk_WhenTheRoundWasClosed_ShouldKeepItsVotes()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "First", "Second");
        await QaRowSeed.VoteAsync(qa.RoundId, "guest-a", 2);
        await Rows.CloseAsync(qa.RoundId, joinedAtClose: 1);

        var item = (await ReadAsync(qa)).Single();

        item.Rounds.Single().Round.Open.ShouldBeFalse();
        Asked(item).Items.Select(q => (q.Text, q.Votes)).ShouldBe([("Second", 1), ("First", 0)]);
    }

    [Test]
    public async Task Talk_WhenQuestionsAreHiddenWaitingOrWithdrawn_ShouldLeaveThemOut()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "Shown", "Taken back");
        await QaRowSeed.QuestionAsync(qa.RoundId, "Hidden one", hidden: true);
        await QaRowSeed.QuestionAsync(qa.RoundId, "Waiting one", QuestionState.Waiting);
        await QaRowSeed.QuestionAsync(qa.RoundId, "Hidden too", hidden: true);
        await QaRowSeed.WithdrawAsync(qa.RoundId, 2);

        var item = (await ReadAsync(qa)).Single();

        Asked(item).Items.Select(q => q.Text).ShouldBe(["Shown"]);
        (Asked(item).Total, Asked(item).Hidden, item.Rounds.Single().Round.Answered).ShouldBe((1, 2, 1));
    }

    [Test]
    public async Task Talk_WhenAWaitingQuestionWasHidden_ShouldCountItAsHidden()
    {
        var qa = await SeedQaAsync();
        await QaRowSeed.QuestionAsync(qa.RoundId, "Never approved", QuestionState.Waiting, hidden: true);

        var item = (await ReadAsync(qa)).Single();

        Asked(item).Items.ShouldBeEmpty();
        (Asked(item).Total, Asked(item).Hidden).ShouldBe((0, 1));
    }

    [Test]
    public async Task Talk_WhenNothingCountsOrIsHidden_ShouldNotListTheQa()
    {
        var qa = await SeedQaAsync();
        await QaRowSeed.QuestionAsync(qa.RoundId, "Waiting one", QuestionState.Waiting);
        await AskAsync(qa.RoundId, "Taken back");
        await QaRowSeed.WithdrawAsync(qa.RoundId, 2);

        (await ReadAsync(qa)).ShouldBeEmpty();
    }

    [Test]
    public async Task Talk_WhenTheDeckHasNoQaSlide_ShouldGiveNoSlide()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "Asked");

        var item = (await ReadAsync(qa, slides: s => s.Where(slide => slide.Layout != "qa"))).Single();

        (item.Slide, item.SlideId, item.Deleted).ShouldBe((null, null, false));
        item.Rounds.Single().Round.Question.ShouldBe("Questions from the room");
    }

    // A running talk is not a snapshot: the Q&A is the deck's own list, so it stays when its slide isn't among them yet.
    [Test]
    public async Task Talk_WhenTheQaSlideWasAddedDuringTheRead_ShouldStillGiveTheQuestions()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "Asked");

        var during = (await ReadAsync(qa, slides: s => s.Where(slide => slide.Id != qa.QaSlideId))).Single();
        var next = (await ReadAsync(qa)).Single();

        (during.Slide, during.SlideId).ShouldBe((null, null));
        Asked(during).Items.Select(q => q.Text).ShouldBe(["Asked"]);
        (next.Slide, next.SlideId).ShouldBe((qa.QaSlide, qa.QaSlideId.ToString()));
    }

    [Test]
    public async Task Talk_WhenAQuestionWasTranslated_ShouldGiveTheSpeakersText()
    {
        var qa = await SeedQaAsync();
        var question = await QaRowSeed.QuestionAsync(qa.RoundId, "แบ่งอย่างไร", language: "th");
        await QaRowSeed.TranslationAsync(qa.RoundId, question.Position, "en", "How to split?");
        await QaRowSeed.QuestionAsync(qa.RoundId, "ยังไม่แปล", language: "th");

        var item = (await ReadAsync(qa)).Single();

        Asked(item).Items.Select(q => q.Text).ShouldBe(["How to split?", "ยังไม่แปล"]);
    }

    [Test]
    public async Task Talk_WhenThereAreMoreQuestionsThanAskedFor_ShouldGiveTheFirstAndTheTotal()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, [.. Enumerable.Range(1, 9).Select(i => $"Question {i}")]);

        var item = (await ReadAsync(qa)).Single();

        Asked(item).Items.Select(q => q.Text).ShouldBe(["Question 1", "Question 2", "Question 3", "Question 4", "Question 5"]);
        Asked(item).Total.ShouldBe(9);
    }

    [Test]
    public async Task Raw_WhenAQuestionHadAName_ShouldNotHoldIt()
    {
        var qa = await SeedQaAsync();
        await QaRowSeed.QuestionAsync(qa.RoundId, "Why so fast?", guestId: "guest-mei", name: "Nokuthula");
        var items = await ReadAsync(qa);

        var json = JsonSerializer.Serialize(items, Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions);

        json.ShouldContain("Why so fast?");
        json.ShouldNotContain("Nokuthula");
        json.ShouldNotContain("guest-");
    }

    [Test]
    public async Task Talk_WhenTheTalkHadSeveralRounds_ShouldGiveEachWithItsOwnQuestions()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "Before the break");
        await Rows.CloseAsync(qa.RoundId, joinedAtClose: 1);
        Clock.Advance(TimeSpan.FromSeconds(1));
        var later = await QaRowSeed.RoundAsync(qa.DeckId, qa.SessionId);
        await AskAsync(later.Id, "After it", "And one more");

        var item = (await ReadAsync(qa)).Single();

        item.Rounds.Select(r => (r.Round.Id, r.Round.Open, r.Round.Answered))
            .ShouldBe([(qa.RoundId.ToString(), false, 1), (later.Id.ToString(), true, 2)]);
        item.Rounds.Select(r => r.Round.Answers.ShouldBeOfType<RoundAnswers.Asked>().Items.Count).ShouldBe([1, 2]);
    }

    [Test]
    public async Task Talk_WhenTheQaSlideHasATitleOfItsOwn_ShouldGiveIt()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "Asked");
        await Rows.LayoutAsync(qa.QaSlideId, "qa", """{"title":"Ask us anything"}""");

        var item = (await ReadAsync(qa)).Single();

        item.Rounds.Single().Round.Question.ShouldBe("Ask us anything");
    }

    [Test]
    public async Task Talk_WhenTheQaSlideWasDeleted_ShouldGiveNoSlideId()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "Asked");
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            var (isError, _) = await agent.CallToolAsync("delete_slide", new { deck = qa.DeckId, slide = qa.QaSlide });
            isError.ShouldBeFalse();
        }

        var item = (await ReadAsync(qa)).Single();

        (item.Slide, item.SlideId).ShouldBe((null, null));
        Asked(item).Items.Select(q => q.Text).ShouldBe(["Asked"]);
    }

    [Test]
    public async Task Talk_WhenItHasMoreRoundsAndQuestions_ShouldUseTheSameNumberOfQueries()
    {
        var qa = await SeedQaAsync();
        await AskAsync(qa.RoundId, "First");
        var (one, oneQueries) = await CountedAsync(qa);
        var roundId = qa.RoundId;
        for (var round = 0; round < 3; round++)
        {
            for (var n = 0; n < 5; n++)
            {
                var question = await QaRowSeed.QuestionAsync(roundId, $"คำถาม {round} {n}", language: "th");
                await QaRowSeed.TranslationAsync(roundId, question.Position, "en", $"Question {round} {n}");
            }
            if (round < 2)
            {
                await Rows.CloseAsync(roundId, joinedAtClose: 1);
                Clock.Advance(TimeSpan.FromSeconds(1));
                roundId = (await QaRowSeed.RoundAsync(qa.DeckId, qa.SessionId)).Id;
            }
        }

        var (three, threeQueries) = await CountedAsync(qa);

        one.Single().Rounds.Count.ShouldBe(1);
        three.Single().Rounds.Select(r => r.Round.Answered).ShouldBe([6, 5, 5]);
        oneQueries.ShouldBeGreaterThan(0);
        threeQueries.ShouldBe(oneQueries);
    }

    // The app's own background work queries too, so only the commands of this call's own flow count: the flag is set in it
    // and nowhere else.
    private async Task<(IReadOnlyList<ResultItem> Items, int Queries)> CountedAsync(SeededQa qa)
    {
        var mine = new AsyncLocal<bool>();
        var count = 0;
        _commands.Before = _ =>
        {
            if (mine.Value)
            {
                Interlocked.Increment(ref count);
            }
            return Task.CompletedTask;
        };
        var items = await ReadAsync(qa, counting: () => mine.Value = true);
        _commands.Before = null;
        return (items, count);
    }

    private static RoundAnswers.Asked Asked(ResultItem item) => item.Rounds.Single().Round.Answers.ShouldBeOfType<RoundAnswers.Asked>();

    private async Task AskAsync(Guid roundId, params string[] texts)
    {
        foreach (var text in texts)
        {
            await QaRowSeed.QuestionAsync(roundId, text);
        }
    }

    // counting is called once the talk is read, so only the source's own queries follow it.
    private async Task<IReadOnlyList<ResultItem>> ReadAsync(
        SeededQa qa,
        Func<IEnumerable<ResultSlide>, IEnumerable<ResultSlide>>? slides = null,
        Action? counting = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var all = await services.GetRequiredService<ResultSlides>().ReadAsync(qa.DeckId);
        var talk = new ResultTalk(qa.DeckId, qa.SessionId, true, [.. slides?.Invoke(all) ?? all], new Dictionary<Guid, Core.Polls.PollAnswersForm>());
        var source = services.GetRequiredService<IQaTalkResults>();
        counting?.Invoke();
        return await source.ReadAsync(talk, 5, CancellationToken.None);
    }
}
