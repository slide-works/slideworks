using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.SessionResults;

// Which talks the results list (SW-12 K5), read through the route. Every test has a deck of its own, gone live.
[TestFixture]
public class TalkListTests : PollTestFixture
{
    private readonly SqlCommandCounter _sql = new();

    private QuickPollSeed Quick => new(Factory.Services);

    private QuizRowSeed Quiz => new(Factory.Services);

    private QaRowSeed Qa => new(Factory.Services);

    protected override void ConfigurePollServices(IServiceCollection services) => _sql.AddTo(services);

    [TestCase("pick")]
    [TestCase("typed text")]
    [TestCase("word")]
    [TestCase("hidden word")]
    [TestCase("slide word")]
    [TestCase("hidden slide word")]
    [TestCase("wall answer")]
    [TestCase("hidden wall answer")]
    [TestCase("quick poll")]
    [TestCase("quiz answer")]
    [TestCase("open question")]
    [TestCase("answered question")]
    [TestCase("hidden question")]
    [TestCase("hidden waiting question")]
    public async Task List_WhenTheOnlyAnswerIsOfOneKind_ShouldListTheTalk(string kind)
    {
        var talk = await SeedPollAsync();
        await AnswerAsync(talk, kind);
        await EndAsync(talk);

        var list = await ListAsync(talk.DeckId);

        list.Talks.ShouldHaveSingleItem().Id.ShouldBe(talk.SessionId.ToString());
        list.WithoutAnswers.ShouldBe(0);
    }

    [TestCase(QuestionState.Open, true, false)]
    [TestCase(QuestionState.Open, true, true)]
    [TestCase(QuestionState.Waiting, false, false)]
    public async Task List_WhenTheOnlyQuestionWasWithdrawn_ShouldCountTheTalkInstead(QuestionState state, bool withdrawn, bool hidden)
    {
        var talk = await SeedPollAsync();
        var round = await QaRoundAsync(talk);
        var question = await Qa.QuestionAsync(round.Id, "Why?", state, hidden);
        await Qa.VoteAsync(round.Id, "guest-voter", question.Position + 1);
        if (withdrawn)
        {
            await Qa.WithdrawAsync(round.Id, question.Position + 1);
        }
        await EndAsync(talk);

        var list = await ListAsync(talk.DeckId);

        list.Talks.ShouldBeEmpty();
        list.WithoutAnswers.ShouldBe(1);
    }

    [Test]
    public async Task List_WhenTalksWereAnswered_ShouldGiveThemNewestFirst()
    {
        var first = await SeedPollAsync();
        await AnswerAsync(first, "pick");
        await JoinAsync(first.SessionId, 3);
        await EndAsync(first);
        Clock.Advance(TimeSpan.FromDays(1));
        var second = await GoLiveAsync(first);
        await AnswerAsync(second, "pick");
        await JoinAsync(second.SessionId, 1);

        var list = await ListAsync(first.DeckId);

        list.Talks.Select(t => (t.Id, t.Joined, t.Live))
            .ShouldBe([(second.SessionId.ToString(), 1, true), (first.SessionId.ToString(), 3, false)]);
        list.Talks[0].StartedOn.ShouldNotBe(list.Talks[1].StartedOn);
        list.WithoutAnswers.ShouldBe(0);
    }

    [Test]
    public async Task List_WhenTalksStartedTogether_ShouldOrderThemById()
    {
        var talk = await SeedPollAsync();
        List<string> ids = [];
        for (var n = 0; n < 6; n++)
        {
            await AnswerAsync(talk, "pick");
            ids.Add(talk.SessionId.ToString());
            await EndAsync(talk);
            talk = await GoLiveAsync(talk);
        }

        var list = await ListAsync(talk.DeckId);

        list.Talks.Select(t => t.StartedOn).Distinct().Count().ShouldBe(1);
        list.Talks.Select(t => t.Id).ShouldBe(ids.Order(StringComparer.Ordinal));
    }

    [Test]
    public async Task List_WhenTheDeckHasManyTalks_ShouldUseTheSameNumberOfQueries()
    {
        var talk = await SeedPollAsync();
        await AnswerAsync(talk, "pick");
        var path = $"/api/decks/{talk.DeckId}/results";
        _sql.Reset();
        await ListAsync(talk.DeckId);
        var forOne = _sql.RequestCountOf(path);
        foreach (var kind in new[] { "word", "open question", "quiz answer", "pick" })
        {
            await EndAsync(talk);
            Clock.Advance(TimeSpan.FromMinutes(1));
            talk = await GoLiveAsync(talk);
            await AnswerAsync(talk, kind);
        }
        _sql.Reset();

        var list = await ListAsync(talk.DeckId);

        list.Talks.Count.ShouldBe(5);
        forOne.ShouldBePositive();
        _sql.RequestCountOf(path).ShouldBe(forOne);
    }

    [Test]
    public async Task List_WhenARunningTalkHasNoAnswer_ShouldLeaveItOutOfBothNumbers()
    {
        var ended = await SeedPollAsync();
        await EndAsync(ended);
        Clock.Advance(TimeSpan.FromMinutes(1));
        await GoLiveAsync(ended);

        var list = await ListAsync(ended.DeckId);

        list.Talks.ShouldBeEmpty();
        list.WithoutAnswers.ShouldBe(1);
    }

    [Test]
    public async Task List_WhenAnotherDeckWasAnswered_ShouldLeaveItsTalksOut()
    {
        var theirs = await SeedPollAsync();
        await AnswerAsync(theirs, "pick");
        var mine = await SeedPollAsync();
        await AnswerAsync(mine, "word");

        var list = await ListAsync(mine.DeckId);

        list.Talks.ShouldHaveSingleItem().Id.ShouldBe(mine.SessionId.ToString());
        list.WithoutAnswers.ShouldBe(0);
    }

    [Test]
    public async Task List_WhenTheDeckHasNoTalks_ShouldGiveItsTitleAlone()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var list = await ListAsync(deck);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        list.Title.ShouldBe(await db.Decks.Where(d => d.Id == deck).Select(d => d.Title).SingleAsync());
        list.Talks.ShouldBeEmpty();
        list.WithoutAnswers.ShouldBe(0);
    }

    // The one thing somebody did in the talk.
    private async Task AnswerAsync(SeededPoll talk, string kind)
    {
        switch (kind)
        {
            case "pick":
                await Rows.AnswerAsync((await Rows.RoundAsync(talk.SlideId, talk.SessionId)).Id, "guest-a", 0);
                break;
            case "typed text":
                await Rows.TextAsync((await Rows.RoundAsync(talk.SlideId, talk.SessionId)).Id, "guest-a", "Shorter meetings");
                break;
            case "word" or "hidden word":
                var cloud = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, talk.Slide, QuickPreset.Cloud);
                var words = await Quick.OpenRoundAsync(cloud.Id);
                await Quick.EntryAsync(words.Id, "guest-a", "calm", hidden: kind == "hidden word");
                break;
            case "slide word" or "hidden slide word" or "wall answer" or "hidden wall answer":
                var layout = kind.EndsWith("wall answer", StringComparison.Ordinal) ? "open-text" : "word-cloud";
                var opened = await OpenSlideRoundAsync(talk, layout);
                await Quick.EntryAsync(opened, "guest-a", "calm", hidden: kind.StartsWith("hidden", StringComparison.Ordinal));
                break;
            case "quick poll":
                var quick = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, talk.Slide);
                await Rows.AnswerAsync((await Quick.RoundAsync(quick.Id)).Id, "guest-a", 0);
                break;
            case "quiz answer":
                await Quiz.QuizAsync(talk.SlideId);
                var run = await Quiz.RunAsync(talk.SlideId, talk.SessionId);
                await Quiz.AnswerAsync((await Quiz.OpenAsync(run, 1)).Id, "guest-a", 0, 1000);
                break;
            default:
                var round = await QaRoundAsync(talk);
                var state = kind switch
                {
                    "open question" => QuestionState.Open,
                    "answered question" => QuestionState.Answered,
                    "hidden question" => QuestionState.Open,
                    "hidden waiting question" => QuestionState.Waiting,
                    _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unknown kind of answer."),
                };
                await Qa.QuestionAsync(round.Id, "Why?", state, hidden: kind.StartsWith("hidden", StringComparison.Ordinal));
                break;
        }
    }

    // Adds the slide to the live deck, opens its round through the presenter's route and gives the round's id.
    private async Task<Guid> OpenSlideRoundAsync(SeededPoll talk, string layout)
    {
        int slide;
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            slide = (await DeckSeed.AddSlideAsync(agent, talk.DeckId, layout, """{"question":"How do you feel?"}""")).GetProperty("slide").GetInt32();
        }
        using var response = await Client.PostAsync($"/api/decks/{talk.DeckId}/slides/{slide}/response/open", null);
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.OpenRounds.Where(r => r.SessionId == talk.SessionId && r.ClosedAt == null).Select(r => r.Id).SingleAsync();
    }

    // The Q&A round that going live opened.
    private async Task<PollRound> QaRoundAsync(SeededPoll talk)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PollRounds.AsNoTracking().SingleAsync(r => r.SessionId == talk.SessionId && r.Kind == PollKind.Qa);
    }

    private async Task<TalkList> ListAsync(string deck)
        => (await Client.GetFromJsonAsync<TalkList>($"/api/decks/{deck}/results")).ShouldNotBeNull();

    private async Task EndAsync(SeededPoll talk)
        => (await Client.DeleteAsync($"/api/decks/{talk.DeckId}/live")).EnsureSuccessStatusCode();

    // The deck's next talk.
    private async Task<SeededPoll> GoLiveAsync(SeededPoll last)
    {
        using var response = await Client.PostAsync($"/api/decks/{last.DeckId}/live", null);
        response.EnsureSuccessStatusCode();
        var live = await response.Content.ReadFromJsonAsync<JsonElement>();
        return last with { SessionId = Guid.Parse(live.GetProperty("sessionId").GetString()!) };
    }

    private async Task JoinAsync(Guid talk, int guests)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.AudienceJoins.AddRange(Enumerable.Range(1, guests)
            .Select(n => new AudienceJoin { SessionId = talk, GuestId = $"guest-{n}", JoinedAt = Clock.GetUtcNow() }));
        await db.SaveChangesAsync();
    }
}
