using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// The last talk's quick polls (SW-619 C9): which talk it is, which polls are on the list and how each is worded.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollListTests : QuickPollKeepingFixture
{
    [Test]
    public async Task List_WhenTheTalkHasEnded_ShouldWordEachKeptPollInTheOrderAsked()
    {
        var deck = await LiveDeckAsync();
        var choice = await AskedAsync(deck, values: [0, 0, 1]);
        var rating = await AskedAsync(deck, QuickPreset.Rating, "How sure are you?", values: [3, 4, 4]);
        var number = await AskedAsync(deck, QuickPreset.Number, question: null, values: [10, 38, 90]);
        await AskedAsync(deck, question: "Nobody?", values: []);
        await JoinedAsync(deck.SessionId, 4);
        await EndTalkAsync(deck.DeckId);

        var list = await ListAsync(deck.DeckId);

        var dates = Factory.Services.CreateScope().ServiceProvider.GetRequiredService<IDisplayDates>();
        list.GetProperty("playedOn").GetString().ShouldBe(dates.Format((await SessionAsync(deck.SessionId)).StartedAt));
        list.GetProperty("joined").GetInt32().ShouldBe(4);
        var polls = list.GetProperty("polls").EnumerateArray().ToList();
        polls.Select(p => p.GetProperty("id").GetString()).ShouldBe([choice.Id.ToString(), rating.Id.ToString(), number.Id.ToString()]);
        polls.Select(p => p.GetProperty("summary").GetString()).ShouldBe(["Yes 67%", "3.7 of 5", "Middle 38"]);
        polls.Select(p => p.GetProperty("question").GetString()).ShouldBe([QUESTION, "How sure are you?", ""]);
        polls.Select(p => p.GetProperty("answered").GetInt32()).ShouldBe([3, 3, 3]);
        polls.Select(p => p.GetProperty("saved").GetString()).ShouldBe(["none", "none", "none"]);
        polls.Select(p => p.GetProperty("askedOn").GetInt32()).ShouldBe([1, 1, 1]);
    }

    // The answers and the summary are the last answered round's: a later one nobody answered doesn't blank them.
    [Test]
    public async Task List_WhenThereAreSeveralRounds_ShouldReadTheLastAnsweredOne()
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE);
        await RoundWithAsync(quick, 0);
        await RoundWithAsync(quick, 1, 1);
        await RoundWithAsync(quick);
        await EndTalkAsync(deck.DeckId);

        var poll = (await ListAsync(deck.DeckId)).GetProperty("polls")[0];

        (poll.GetProperty("answered").GetInt32(), poll.GetProperty("summary").GetString()).ShouldBe((2, "No 100%"));
    }

    [Test]
    public async Task List_WhenALaterTalkHadNoQuickPoll_ShouldBeEmpty()
    {
        var deck = await LiveDeckAsync();
        await AskedAsync(deck);
        await EndTalkAsync(deck.DeckId);
        Clock.Advance(TimeSpan.FromHours(1));
        await GoLiveAsync(deck.DeckId);
        // A talk still running is not the last one yet.
        (await ListAsync(deck.DeckId)).GetProperty("polls").GetArrayLength().ShouldBe(1);

        await EndTalkAsync(deck.DeckId);

        var list = await ListAsync(deck.DeckId);
        list.GetProperty("polls").GetArrayLength().ShouldBe(0);
        list.GetProperty("playedOn").ValueKind.ShouldBe(JsonValueKind.Null);
        list.GetProperty("joined").GetInt32().ShouldBe(0);
    }

    // 23 of 40 is 57.5%, which the big screen shows as 57%: its doubles come out just under the half.
    [Test]
    public void Summary_ShouldRoundAsTheBigScreenDoes()
    {
        QuickPollTalks.Summary("{}", new PollFinal(["Yes", "No"], [23, 17], 40)).ShouldBe("Yes 57%");
    }

    [Test]
    public void Summary_WhenTheMiddleIsLarge_ShouldGroupItsDigits()
    {
        QuickPollTalks.Summary("{}", new PollFinal([], [], 3, new QuestionResults.Guess([], 1_000_000))).ShouldBe("Middle 1,000,000");
    }

    private async Task JoinedAsync(Guid sessionId, int guests)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.AudienceJoins.AddRange(Enumerable.Range(0, guests).Select(i => new AudienceJoin { SessionId = sessionId, GuestId = $"joined-{i}", JoinedAt = Clock.GetUtcNow() }));
        await db.SaveChangesAsync();
    }
}
