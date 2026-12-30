using System.Net;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// What each action does in each state (SW-619 C5): one test per cell of the Start, Close, Reveal, Back, New round and Size
// columns. "none" is a talk with no quick poll of its own; an action there names the last talk's, which was never dismissed.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollLifecycleTests : QuickPollActionFixture
{
    [Test]
    public async Task Start_WhenNone_ShouldOpenRoundOne()
    {
        var deck = await LiveDeckAsync();

        var view = await ViewAsync(await StartAsync(deck.DeckId));

        view.GetProperty("phase").GetString().ShouldBe("open");
        view.GetProperty("number").GetInt32().ShouldBe(1);
        (await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem().ClosedAt.ShouldBeNull();
        Publisher.PublishedFor(deck.DeckId).ShouldBe([SLIDE]);
        Gone.GoneFor(deck.DeckId).ShouldBeEmpty();
        (await LatestActivityAsync(deck.DeckId)).ShouldBe("started a quick poll on slide 1");
    }

    [Test]
    public async Task Start_WhenOneIsOpen_ShouldBeRefused()
    {
        var deck = await LiveDeckAsync();
        await OpenAsync(deck);
        var before = await SnapshotAsync(deck.DeckId);

        (await RefusalAsync(await StartAsync(deck.DeckId))).ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.QUICK_POLL_OPEN));

        (await SnapshotAsync(deck.DeckId)).ShouldBe(before);
    }

    [Test]
    public async Task Start_WhenAResultIsShowing_ShouldDismissItAndOpenTheNewOne()
    {
        var deck = await LiveDeckAsync();
        var old = await ClosedAsync(deck);

        var view = await ViewAsync(await StartAsync(deck.DeckId));

        view.GetProperty("phase").GetString().ShouldBe("open");
        view.GetProperty("number").GetInt32().ShouldBe(1);
        view.GetProperty("quick").GetProperty("id").GetString().ShouldNotBe(old.Id.ToString());
        (await RowAsync(old.Id)).DismissedAt.ShouldNotBeNull();
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, old.Id)]);
        Publisher.PublishedFor(deck.DeckId).ShouldBe([SLIDE]);
    }

    [Test]
    public async Task Start_WhenTheLastOneWasDismissed_ShouldOpenRoundOne()
    {
        var deck = await LiveDeckAsync();
        var old = await ClosedAsync(deck);
        await Quick.DismissAsync(old.Id);

        var view = await ViewAsync(await StartAsync(deck.DeckId));

        view.GetProperty("number").GetInt32().ShouldBe(1);
        view.GetProperty("quick").GetProperty("id").GetString().ShouldNotBe(old.Id.ToString());
        Gone.GoneFor(deck.DeckId).ShouldBeEmpty();
    }

    [TestCase("close")]
    [TestCase("reveal")]
    [TestCase("back")]
    [TestCase("round")]
    [TestCase("size")]
    public async Task Action_WhenNone_ShouldBeRefused(string action)
    {
        var deck = await LiveDeckAsync();
        var (last, _) = await OpenAsync(deck);
        (await Client.DeleteAsync($"/api/decks/{deck.DeckId}/live")).EnsureSuccessStatusCode();
        (await Client.PostAsync($"/api/decks/{deck.DeckId}/live", null)).EnsureSuccessStatusCode();

        var (refusal, before, after) = await AttemptAsync(deck, last.Id, action);

        refusal.ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.WRONG_PHASE));
        after.ShouldBe(before);
    }

    [TestCase("back")]
    [TestCase("round")]
    public async Task Action_WhenOpen_ShouldBeRefused(string action)
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);

        var (refusal, before, after) = await AttemptAsync(deck, quick.Id, action);

        refusal.ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.WRONG_PHASE));
        after.ShouldBe(before);
    }

    [TestCase("close")]
    [TestCase("reveal")]
    [TestCase("size")]
    public async Task Action_WhenAResultIsShowing_ShouldBeRefused(string action)
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck);

        var (refusal, before, after) = await AttemptAsync(deck, quick.Id, action);

        refusal.ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.WRONG_PHASE));
        after.ShouldBe(before);
    }

    [TestCase("close")]
    [TestCase("reveal")]
    [TestCase("back")]
    [TestCase("round")]
    [TestCase("size")]
    public async Task Action_WhenDismissed_ShouldBeRefused(string action)
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck);
        await Quick.DismissAsync(quick.Id);

        var (refusal, before, after) = await AttemptAsync(deck, quick.Id, action);

        refusal.ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.WRONG_PHASE));
        after.ShouldBe(before);
    }

    [TestCase("close")]
    [TestCase("reveal")]
    [TestCase("back")]
    [TestCase("round")]
    [TestCase("size")]
    public async Task Action_WhenTheTalkHasEnded_ShouldSayNotLive(string action)
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);
        (await Client.DeleteAsync($"/api/decks/{deck.DeckId}/live")).EnsureSuccessStatusCode();

        var (refusal, before, after) = await AttemptAsync(deck, quick.Id, action);

        refusal.ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.NOT_LIVE));
        after.ShouldBe(before);
    }

    [TestCase("close")]
    [TestCase("reveal")]
    [TestCase("back")]
    [TestCase("round")]
    [TestCase("size")]
    public async Task Action_WhenTheIdIsNotThisDecks_ShouldBe404(string action)
    {
        var deck = await LiveDeckAsync();
        var other = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(other);

        (await RefusalAsync(await ActAsync(deck.DeckId, quick.Id, action))).ShouldBe((HttpStatusCode.NotFound, QuickPollRefusals.NOT_FOUND));
    }

    [Test]
    public async Task Close_WhenOpen_ShouldCloseAndTurnSmallOff()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 2);
        await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "size"));

        var view = await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "close"));

        view.GetProperty("phase").GetString().ShouldBe("closed");
        view.GetProperty("answered").GetInt32().ShouldBe(2);
        view.GetProperty("quick").GetProperty("small").GetBoolean().ShouldBeFalse();
        view.GetProperty("quick").GetProperty("dismissed").GetBoolean().ShouldBeFalse();
        (await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem().Final!.Answered.ShouldBe(2);
        Gone.GoneFor(deck.DeckId).ShouldBeEmpty();
        Publisher.PublishedFor(deck.DeckId).ShouldBe([SLIDE, SLIDE]);
        (await LatestActivityAsync(deck.DeckId)).ShouldBe("closed a quick poll on slide 1 with 2 answers");
    }

    [Test]
    public async Task Close_WhenNobodyAnswered_ShouldDismissAndPublishGone()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);

        var view = await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "close"));

        view.GetProperty("quick").GetProperty("dismissed").GetBoolean().ShouldBeTrue();
        (await RowAsync(quick.Id)).DismissedAt.ShouldNotBeNull();
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
        Publisher.PublishedFor(deck.DeckId).ShouldBeEmpty();
        (await LatestActivityAsync(deck.DeckId)).ShouldBe("closed a quick poll on slide 1 with 0 answers");
    }

    [Test]
    public async Task Close_WhenANewRoundHasNoAnswersAfterAKeptOne_ShouldKeepThePollShowingThatRound()
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck, answers: 2);
        await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "round"));

        var view = await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "close"));

        view.GetProperty("quick").GetProperty("dismissed").GetBoolean().ShouldBeFalse();
        view.GetProperty("number").GetInt32().ShouldBe(2);
        view.GetProperty("answered").GetInt32().ShouldBe(0);
        view.GetProperty("rounds").EnumerateArray().Select(r => r.GetProperty("answered").GetInt32()).ShouldBe([2, 0]);
        Gone.GoneFor(deck.DeckId).ShouldBeEmpty();
    }

    [Test]
    public async Task Reveal_WhenResultsAreHidden_ShouldShowThem()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck, hideResults: true);

        var view = await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "reveal"));

        view.GetProperty("revealed").GetBoolean().ShouldBeTrue();
        view.GetProperty("roomSeesCounts").GetBoolean().ShouldBeTrue();
        Publisher.PublishedFor(deck.DeckId).ShouldBe([SLIDE]);
        var (refusal, before, after) = await AttemptAsync(deck, quick.Id, "reveal");

        refusal.ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.ALREADY_VISIBLE));
        after.ShouldBe(before);
    }

    [Test]
    public async Task Reveal_WhenTheRoomAlreadySeesThem_ShouldBeRefused()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);

        var (refusal, before, after) = await AttemptAsync(deck, quick.Id, "reveal");

        refusal.ShouldBe((HttpStatusCode.Conflict, QuickPollRefusals.ALREADY_VISIBLE));
        after.ShouldBe(before);
    }

    [Test]
    public async Task Back_WhenAResultIsShowing_ShouldDismissAndPublishGone()
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck);

        var view = await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "back"));

        view.GetProperty("quick").GetProperty("dismissed").GetBoolean().ShouldBeTrue();
        (await RowAsync(quick.Id)).DismissedAt.ShouldNotBeNull();
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
        Publisher.PublishedFor(deck.DeckId).ShouldBeEmpty();
    }

    [Test]
    public async Task NewRound_WhenAResultIsShowing_ShouldOpenTheNextAndKeepTheEarlierCounts()
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck, answers: 3);

        var view = await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "round"));

        view.GetProperty("phase").GetString().ShouldBe("open");
        view.GetProperty("number").GetInt32().ShouldBe(2);
        view.GetProperty("answered").GetInt32().ShouldBe(0);
        view.GetProperty("rounds").EnumerateArray().Select(r => r.GetProperty("answered").GetInt32()).ShouldBe([3]);
        var rounds = await RoundsAsync(deck.DeckId);
        rounds.Count.ShouldBe(2);
        rounds[0].Final!.Counts.ShouldBe([3, 0]);
        rounds[1].ClosedAt.ShouldBeNull();
        Publisher.PublishedFor(deck.DeckId).ShouldBe([SLIDE]);
    }

    [Test]
    public async Task Size_WhenOpen_ShouldChangeIt()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);

        var view = await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "size"));

        view.GetProperty("quick").GetProperty("small").GetBoolean().ShouldBeTrue();
        (await RowAsync(quick.Id)).Small.ShouldBeTrue();
        Publisher.PublishedFor(deck.DeckId).ShouldBe([SLIDE]);
    }

    // Tries the action, with the rows as they were before it and after it.
    private async Task<((HttpStatusCode, string?) Refusal, string Before, string After)> AttemptAsync(SeededPoll deck, Guid quickId, string action)
    {
        var before = await SnapshotAsync(deck.DeckId);
        var refusal = await RefusalAsync(await ActAsync(deck.DeckId, quickId, action));
        return (refusal, before, await SnapshotAsync(deck.DeckId));
    }
}
