using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The rounds of a talk's slides and quick polls that took picks or values (SW-12 K4), from rows as the app stores them.
[TestFixture]
public class PollTalkResultsTests : PollTestFixture
{
    private const string BULLETS = """{"title":"Notes","bullets":["One"]}""";

    private readonly CommandHook _commands = new();

    protected override void ConfigurePollServices(IServiceCollection services) => services.ConfigureAppDbContext(options => options.AddInterceptors(_commands));

    private QuickPollSeed Quick => new(Factory.Services);

    [Test]
    public async Task Talk_WhenAPollHadTwoRounds_ShouldGiveBothWithTheirOwnOptions()
    {
        var poll = await SeedPollAsync("Which?", ["Old wording", "Other"]);
        var first = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(first.Id, "guest-1", 0);
        await Rows.CloseAsync(first.Id, joinedAtClose: 1);
        await Rows.LayoutAsync(poll.SlideId, "poll", """{"question":"Which now?","options":["New wording","Other"]}""");
        Later();
        var second = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);
        await Rows.AnswerAsync(second.Id, "guest-1", 1);

        var item = (await ReadAsync(poll)).Single();

        (item.Id, item.Quick, item.Slide, item.SlideId, item.Deleted, item.Edited)
            .ShouldBe((poll.SlideId.ToString(), false, poll.Slide, poll.SlideId.ToString(), false, false));
        item.Rounds.Select(r => (r.Round.Id, r.Round.Question, r.Round.Open)).ShouldBe([(first.Id.ToString(), "Which?", false), (second.Id.ToString(), "Which now?", true)]);
        Options(item.Rounds[0]).ShouldBe([("Old wording", 1), ("Other", 0)]);
        Options(item.Rounds[1]).ShouldBe([("New wording", 0), ("Other", 1)]);
    }

    [TestCase("""{"question":"Which?","options":["A","B"]}""", false)]
    [TestCase("""{"question":"Which now?","options":["A","B"]}""", true)]
    [TestCase("""{"question":"Which?","options":["A","C"]}""", true)]
    [TestCase("""{"question":"Which?","options":["B","A"]}""", true)]
    public async Task Talk_WhenTheSlideChangedAfterItsNewestRound_ShouldSayEdited(string slots, bool edited)
    {
        var poll = await SeedPollAsync("Which?", ["A", "B"]);
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.CloseAsync(round.Id, joinedAtClose: 1);
        await Rows.LayoutAsync(poll.SlideId, "poll", slots);

        var item = (await ReadAsync(poll)).Single();

        item.Edited.ShouldBe(edited);
        item.Rounds.Single().Round.Question.ShouldBe("Which?");
    }

    [Test]
    public async Task Talk_WhenASlideWasDeleted_ShouldStillGiveItsRounds()
    {
        var poll = await SeedPollAsync("Which?", ["A", "B"]);
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(round.Id, "guest-1", 1);
        await Rows.CloseAsync(round.Id, joinedAtClose: 1);
        await DeleteSlideAsync(poll);

        var item = (await ReadAsync(poll)).Single();

        (item.Slide, item.SlideId, item.Deleted, item.Edited).ShouldBe((null, null, true, false));
        Options(item.Rounds.Single()).ShouldBe([("A", 0), ("B", 1)]);
    }

    [Test]
    public async Task Talk_WhenASlideBecameAnotherLayout_ShouldStillRead()
    {
        var bullets = await SeedPollAsync("Which?", ["A", "B"]);
        var gone = await Rows.RoundAsync(bullets.SlideId, bullets.SessionId);
        await Rows.AnswerAsync(gone.Id, "guest-1", 0);
        await Rows.CloseAsync(gone.Id, joinedAtClose: 1);
        await Rows.LayoutAsync(bullets.SlideId, "bullets", BULLETS);

        var item = (await ReadAsync(bullets)).Single();

        item.Edited.ShouldBeTrue();
        item.Rounds.Single().Round.Question.ShouldBe("Which?");
        Options(item.Rounds.Single()).ShouldBe([("A", 1), ("B", 0)]);
    }

    [Test]
    public async Task Talk_WhenASlideBecameAnotherLayout_ShouldStillReadARoundOfEach()
    {
        var poll = await SeedPollAsync("Which?", ["A", "B"]);
        var first = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.CloseAsync(first.Id, joinedAtClose: 1);
        await Rows.LayoutAsync(poll.SlideId, ScalesQuestion.LAYOUT, QuestionSeed.SCALES);
        Later();
        var second = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);
        await Rows.ValuesAsync(second.Id, "guest-1", 3, 4);

        var open = (await ReadAsync(poll)).Single();
        await Rows.CloseAsync(second.Id, joinedAtClose: 1);
        var closed = (await ReadAsync(poll)).Single();

        open.Rounds.Select(r => r.Round.Type).ShouldBe(["poll", "scales"]);
        Options(open.Rounds[0]).ShouldBe([("A", 0), ("B", 0)]);
        closed.Rounds.Select(r => r.Round.Type).ShouldBe(["poll", "scales"]);
        closed.Edited.ShouldBeFalse();
    }

    [Test]
    public async Task Talk_WhenAnOldRoundKeptNothing_ShouldUseTheSlideAsItIsNow()
    {
        var poll = await SeedPollAsync("Which?", ["A", "B"]);
        var bare = await SeedPollAsync("Gone?", ["A", "B"]);
        var old = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.CloseAsync(old.Id, joinedAtClose: 1, asBefore: true);
        var bulleted = await Rows.RoundAsync(bare.SlideId, bare.SessionId);
        await Rows.CloseAsync(bulleted.Id, joinedAtClose: 1, asBefore: true);
        await Rows.LayoutAsync(poll.SlideId, "poll", """{"question":"Which now?","options":["A","B"]}""");
        await Rows.LayoutAsync(bare.SlideId, "bullets", BULLETS);

        var kept = (await ReadAsync(poll)).Single();
        var empty = (await ReadAsync(bare)).Single();

        kept.Rounds.Single().Round.Question.ShouldBe("Which now?");
        kept.Edited.ShouldBeFalse();
        empty.Rounds.Single().Round.Question.ShouldBe("");
    }

    [TestCase(ScalesQuestion.LAYOUT)]
    [TestCase("bullets")]
    public async Task Talk_WhenAnOpenRoundsSlideChangedShape_ShouldLeaveThatRoundOut(string layout)
    {
        var poll = await SeedPollAsync("Which?", ["A", "B"]);
        var closed = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.CloseAsync(closed.Id, joinedAtClose: 1);
        Later();
        await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);
        await Rows.LayoutAsync(poll.SlideId, layout, layout == "bullets" ? BULLETS : QuestionSeed.SCALES);

        var item = (await ReadAsync(poll)).Single();

        item.Rounds.Select(r => r.Round.Id).ShouldBe([closed.Id.ToString()]);
        item.Edited.ShouldBeFalse();
    }

    [Test]
    public async Task Talk_WhenAPollTookTypedAnswersInALaterRound_ShouldGiveOnlyTheChoiceRound()
    {
        var poll = await SeedPollAsync("Which?", ["A", "B"]);
        var picked = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(picked.Id, "guest-1", 0);
        await Rows.CloseAsync(picked.Id, joinedAtClose: 1);
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Answers = PollAnswersForm.Text });
        var typed = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);
        await Rows.TextAsync(typed.Id, "guest-1", "Ship it");

        var item = (await ReadAsync(poll)).Single();

        item.Rounds.Select(r => r.Round.Id).ShouldBe([picked.Id.ToString()]);
    }

    [Test]
    public async Task Talk_WhenAQuickPollHasNoAnswer_ShouldLeaveItOut()
    {
        var poll = await SeedPollAsync("Which?", ["A", "B"]);
        var slidePoll = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.CloseAsync(slidePoll.Id, joinedAtClose: 1);
        var unanswered = await Quick.QuickPollAsync(poll.DeckId, poll.SessionId, poll.Slide);
        await Quick.CloseAsync((await Quick.RoundAsync(unanswered.Id)).Id);
        await Quick.DismissAsync(unanswered.Id);
        var cloud = await Quick.QuickPollAsync(poll.DeckId, poll.SessionId, poll.Slide, QuickPreset.Cloud);
        await Quick.EntryAsync((await Quick.OpenRoundAsync(cloud.Id)).Id, "guest-1", "fast");
        await Quick.DismissAsync(cloud.Id);
        Later();
        var answered = await Quick.QuickPollAsync(poll.DeckId, poll.SessionId, poll.Slide, question: "Lunch?");
        var empty = await Quick.RoundAsync(answered.Id);
        await Quick.CloseAsync(empty.Id);
        Later();
        var live = await Quick.RoundAsync(answered.Id);
        await Rows.AnswerAsync(live.Id, "guest-1", 0);

        var items = await ReadAsync(poll);

        items.Select(i => i.Id).ShouldBe([poll.SlideId.ToString(), answered.Id.ToString()]);
        var quick = items[1];
        (quick.Quick, quick.Slide, quick.SlideId, quick.Deleted, quick.Edited).ShouldBe((true, poll.Slide, poll.SlideId.ToString(), false, false));
        quick.Rounds.Select(r => (r.Round.Type, r.Round.Question, r.Round.Open, r.Round.Answered))
            .ShouldBe([("poll", "Lunch?", false, 0), ("poll", "Lunch?", true, 1)]);
        Options(quick.Rounds[1]).ShouldBe([("Yes", 1), ("No", 0)]);
    }

    [Test]
    public async Task Talk_WhenAQuickPollsSlideWasDeleted_ShouldKeepTheNumberItWasAskedOn()
    {
        var poll = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(poll.DeckId, poll.SessionId, poll.Slide, QuickPreset.Rating);
        var round = await Quick.RoundAsync(quick.Id);
        await Rows.ValuesAsync(round.Id, "guest-1", 4);
        await Quick.CloseAsync(round.Id);
        await DeleteSlideAsync(poll);

        var item = (await ReadAsync(poll)).Single();

        (item.Slide, item.SlideId, item.Deleted).ShouldBe((poll.Slide, null, false));
        item.Rounds.Single().Round.Type.ShouldBe("scales");
    }

    [Test]
    public async Task Talk_WhenTheSlideRanInAnotherTalk_ShouldNotGiveThoseRounds()
    {
        var poll = await SeedPollAsync();
        var other = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(other.Id, "guest-1", 0);
        await Rows.CloseAsync(other.Id, joinedAtClose: 1);
        var next = await NextTalkAsync(poll);
        var mine = await Rows.RoundAsync(poll.SlideId, next);

        var item = (await ReadAsync(poll with { SessionId = next })).Single();

        item.Rounds.Select(r => r.Round.Id).ShouldBe([mine.Id.ToString()]);
    }

    // Shown and kept, shown before rounds kept the number, and not shown.
    [TestCase(true, false, 342)]
    [TestCase(true, true, null)]
    [TestCase(false, false, null)]
    public async Task Talk_WhenAGuessWasClosed_ShouldGiveOnlyTheNumberTheRoomSaw(bool shown, bool asBefore, int? real)
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, GuessQuestion.LAYOUT);
        await Rows.SettingsAsync(question.Slide.SlideId, PollSettings.Default with { Answer = 342 });
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1, answerShown: shown, asBefore: asBefore);
        // Changed after the talk.
        await Rows.SettingsAsync(question.Slide.SlideId, PollSettings.Default with { Answer = 400 });

        var item = (await ReadAsync(question.Slide)).Single();

        var guess = item.Rounds.Single().Round.Answers.ShouldBeOfType<RoundAnswers.Guess>();
        guess.Real.ShouldBe(real);
        guess.Middle.ShouldBeNull();
    }

    [Test]
    public async Task Talk_WhenItHasMoreQuestions_ShouldUseTheSameNumberOfQueries()
    {
        var poll = await SeedPollAsync();
        await AnsweredAsync(poll.SlideId, poll.SessionId);
        await AnsweredQuickAsync(poll);
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            for (var i = 0; i < 10; i++)
            {
                await DeckSeed.AddSlideAsync(agent, poll.DeckId, "poll", $$"""{"question":"Q{{i}}?","options":["A","B"]}""");
            }
        }
        List<Guid> others;
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var slides = await scope.ServiceProvider.GetRequiredService<ResultSlides>().ReadAsync(poll.DeckId);
            others = [.. slides.Where(s => s.Layout == "poll" && s.Id != poll.SlideId).OrderBy(s => s.Number).Select(s => s.Id)];
        }
        // Each read has one open round, which is counted from its answers.
        var open = await OpenAsync(others[0], poll.SessionId, guests: 1);

        var (few, fewQueries) = await CountedAsync(poll);

        await Rows.CloseAsync(open, joinedAtClose: 1);
        foreach (var slide in others.Skip(1).Take(8))
        {
            await AnsweredAsync(slide, poll.SessionId, guests: 5);
            await AnsweredQuickAsync(poll);
        }
        await OpenAsync(others[9], poll.SessionId, guests: 12);

        var (many, manyQueries) = await CountedAsync(poll);

        few.Count.ShouldBe(3);
        many.Count.ShouldBe(20);
        few.SelectMany(i => i.Rounds).Count(r => r.Round.Open).ShouldBe(1);
        many.SelectMany(i => i.Rounds).Single(r => r.Round.Open).Round.Answered.ShouldBe(12);
        fewQueries.ShouldBeGreaterThan(0);
        manyQueries.ShouldBe(fewQueries);
    }

    private async Task AnsweredAsync(Guid slideId, Guid sessionId, int guests = 1)
        => await Rows.CloseAsync(await OpenAsync(slideId, sessionId, guests), joinedAtClose: guests);

    // An open round of the slide with this many answers.
    private async Task<Guid> OpenAsync(Guid slideId, Guid sessionId, int guests)
    {
        var round = await Rows.RoundAsync(slideId, sessionId);
        for (var n = 1; n <= guests; n++)
        {
            await Rows.AnswerAsync(round.Id, $"guest-{n}", 0);
        }
        return round.Id;
    }

    private async Task AnsweredQuickAsync(SeededPoll poll)
    {
        var quick = await Quick.QuickPollAsync(poll.DeckId, poll.SessionId, poll.Slide);
        var round = await Quick.RoundAsync(quick.Id);
        await Rows.AnswerAsync(round.Id, "guest-1", 0);
        await Quick.CloseAsync(round.Id);
        await Quick.DismissAsync(quick.Id);
    }

    // Rounds are ordered by when they opened, and the app's clock stands still unless a test moves it.
    private void Later() => Clock.Advance(TimeSpan.FromSeconds(1));

    // Ends the talk and goes live again: the id of the deck's next talk.
    private async Task<Guid> NextTalkAsync(SeededPoll poll)
    {
        (await Client.DeleteAsync($"/api/decks/{poll.DeckId}/live")).EnsureSuccessStatusCode();
        var response = await Client.PostAsync($"/api/decks/{poll.DeckId}/live", null);
        response.EnsureSuccessStatusCode();
        var live = await response.Content.ReadFromJsonAsync<JsonElement>();
        return Guid.Parse(live.GetProperty("sessionId").GetString()!);
    }

    private async Task DeleteSlideAsync(SeededPoll poll)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var (isError, _) = await agent.CallToolAsync("delete_slide", new { deck = poll.DeckId, slide = poll.Slide });
        isError.ShouldBeFalse();
    }

    private static IEnumerable<(string, int)> Options(ResultRound round)
        => round.Round.Answers.ShouldBeOfType<RoundAnswers.Choices>().Options.Select(o => (o.Text, o.Count));

    // The app's own background work queries too, so only the commands of this call's own flow count: the flag is set in it
    // and nowhere else.
    private async Task<(IReadOnlyList<ResultItem> Items, int Queries)> CountedAsync(SeededPoll poll)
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
        var items = await ReadAsync(poll, counting: () => mine.Value = true);
        _commands.Before = null;
        return (items, count);
    }

    // counting is called once the talk is read, so only the source's own queries follow it.
    private async Task<IReadOnlyList<ResultItem>> ReadAsync(SeededPoll poll, Action? counting = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var slides = await services.GetRequiredService<ResultSlides>().ReadAsync(poll.DeckId);
        var forms = await services.GetRequiredService<PollForms>().ReadAsync(poll.SessionId, CancellationToken.None);
        var source = services.GetRequiredService<IPollTalkResults>();
        counting?.Invoke();
        return await source.ReadAsync(new ResultTalk(poll.DeckId, poll.SessionId, true, slides, forms), 5, CancellationToken.None);
    }
}
