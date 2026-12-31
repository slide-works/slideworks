using System.Net;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// What each action does to a quick word cloud or short text (SW-619 C5, C11): one test per cell, for each preset. With no
// quick poll there is no id to act on, so Start is the only cell of that row.
[TestFixture("cloud")]
[TestFixture("text")]
[CancelAfter(60000)]
public class QuickOpenLifecycleTests(string preset) : QuickOpenFixture
{
    [Test]
    public async Task Start_WhenNoneIsCurrent_ShouldOpenRoundOne()
    {
        var deck = await LiveDeckAsync();

        var view = await OpenViewAsync(await StartAsync(deck.DeckId, new { slide = SLIDE, preset }));

        (view.GetProperty("phase").GetString(), view.GetProperty("number").GetInt32(), view.GetProperty("question").GetString())
            .ShouldBe(("open", 1, ""));
        view.GetProperty("kind").GetString().ShouldBe(preset == "cloud" ? "word-cloud" : "open-text");
        var row = await RowAsync(Guid.Parse(view.GetProperty("quick").GetProperty("id").GetString()!));
        row.PollId.ShouldBeNull();
        (await OpenRoundsAsync(row.Id)).ShouldHaveSingleItem().ClosedAt.ShouldBeNull();
        (await LatestActivityAsync(deck.DeckId)).ShouldBe($"started a quick poll on slide {SLIDE}");
    }

    [Test]
    public async Task Start_WhenHideResultsIsAsked_ShouldBeRefused()
    {
        var deck = await LiveDeckAsync();

        var refusal = await RefusalAsync(await StartAsync(deck.DeckId, new { slide = SLIDE, preset, hideResults = true }));

        refusal.ShouldBe((HttpStatusCode.BadRequest, "hideResults: not on a word cloud or short text"));
    }

    [Test]
    public async Task Start_WhenOneIsOpen_ShouldBeRefused()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);

        var refusal = await RefusalAsync(await StartAsync(deck.DeckId, new { slide = SLIDE, preset }));

        refusal.ShouldBe((HttpStatusCode.Conflict, "quick_poll_open"));
        (await OpenRoundsAsync(asked.Id)).ShouldHaveSingleItem().ClosedAt.ShouldBeNull();
    }

    [TestCase("close")]
    [TestCase("back")]
    public async Task Start_WhenAResultIsShowingOrGone_ShouldDismissItAndOpenANewOne(string last)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();
        await OpenViewAsync(await QuickAsync(asked, "close"));
        if (last == "back")
        {
            await OpenViewAsync(await QuickAsync(asked, "back"));
        }

        await using var gone = ListenForGone(deck.DeckId);

        var next = await AskAsync(deck, preset);

        next.Id.ShouldNotBe(asked.Id);
        // After Back it has been said already: a start has nothing more to dismiss.
        (await gone.IdsAsync()).ShouldBe(last == "back" ? [] : [asked.Id, asked.Id]);
        await ShouldBeLeftAsync(asked, 1);
        (await OpenRoundsAsync(next.Id)).ShouldHaveSingleItem().Number.ShouldBe(1);
    }

    [Test]
    public async Task Close_WhenOpenWithAnswers_ShouldShowTheResult()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();
        await OpenViewAsync(await QuickAsync(asked, "size"));

        var view = await OpenViewAsync(await QuickAsync(asked, "close"));

        view.GetProperty("phase").GetString().ShouldBe("closed");
        var quick = view.GetProperty("quick");
        (quick.GetProperty("small").GetBoolean(), quick.GetProperty("dismissed").GetBoolean()).ShouldBe((false, false));
        (await LatestActivityAsync(deck.DeckId)).ShouldBe($"closed a quick poll on slide {SLIDE} with 1 answer");
        (await ShownAsync(asked)).GetProperty("phase").GetString().ShouldBe("closed");
    }

    [Test]
    public async Task Close_WhenNobodyAnswered_ShouldDismissIt()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);

        await using var gone = ListenForGone(deck.DeckId);

        var view = await OpenViewAsync(await QuickAsync(asked, "close"));

        (await gone.IdsAsync()).ShouldBe([asked.Id, asked.Id]);
        view.GetProperty("quick").GetProperty("dismissed").GetBoolean().ShouldBeTrue();
        view.GetProperty("entries").GetArrayLength().ShouldBe(0);
        await ShouldBeLeftAsync(asked, 0);
    }

    [TestCase("reveal", "already_visible")]
    [TestCase("back", "wrong_phase")]
    [TestCase("round", "wrong_phase")]
    public async Task Act_WhenItIsOpen_ShouldBeRefused(string action, string error)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);

        var refusal = await RefusalAsync(await QuickAsync(asked, action));

        refusal.ShouldBe((HttpStatusCode.Conflict, error));
        (await OpenRoundsAsync(asked.Id)).ShouldHaveSingleItem().ClosedAt.ShouldBeNull();
    }

    [Test]
    public async Task Size_WhenItIsOpen_ShouldChangeIt()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);

        var view = await OpenViewAsync(await QuickAsync(asked, "size"));

        view.GetProperty("quick").GetProperty("small").GetBoolean().ShouldBeTrue();
    }

    [TestCase("close")]
    [TestCase("reveal")]
    [TestCase("size")]
    public async Task Act_WhenAResultIsShowing_ShouldBeRefused(string action)
    {
        var deck = await LiveDeckAsync();
        var asked = await ResultShowingAsync(deck);

        var refusal = await RefusalAsync(await QuickAsync(asked, action));

        refusal.ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
        (await RowAsync(asked.Id)).DismissedAt.ShouldBeNull();
    }

    [Test]
    public async Task Back_WhenAResultIsShowing_ShouldDismissIt()
    {
        var deck = await LiveDeckAsync();
        var asked = await ResultShowingAsync(deck);
        await using var gone = ListenForGone(deck.DeckId);

        var view = await OpenViewAsync(await QuickAsync(asked, "back"));

        (await gone.IdsAsync()).ShouldBe([asked.Id, asked.Id]);

        (view.GetProperty("phase").GetString(), view.GetProperty("quick").GetProperty("dismissed").GetBoolean()).ShouldBe(("closed", true));
        view.GetProperty("entries").GetArrayLength().ShouldBe(1);
        await ShouldBeLeftAsync(asked, 1);
    }

    [Test]
    public async Task NewRound_WhenAResultIsShowing_ShouldOpenRoundTwoWithNoEntries()
    {
        var deck = await LiveDeckAsync();
        var asked = await ResultShowingAsync(deck);

        var view = await OpenViewAsync(await QuickAsync(asked, "round"));

        (view.GetProperty("phase").GetString(), view.GetProperty("number").GetInt32(), view.GetProperty("entries").GetArrayLength())
            .ShouldBe(("open", 2, 0));
        (await ShownAsync(asked)).GetProperty("number").GetInt32().ShouldBe(2);
    }

    [TestCase("close")]
    [TestCase("reveal")]
    [TestCase("back")]
    [TestCase("round")]
    [TestCase("size")]
    public async Task Act_WhenItIsDismissed_ShouldBeRefused(string action)
    {
        var deck = await LiveDeckAsync();
        var asked = await ResultShowingAsync(deck);
        await OpenViewAsync(await QuickAsync(asked, "back"));

        var refusal = await RefusalAsync(await QuickAsync(asked, action));

        refusal.ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
        (await OpenRoundsAsync(asked.Id)).Count.ShouldBe(1);
    }

    [Test]
    public async Task Move_WhenOpen_ShouldCloseAndDismissIt()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        await using var gone = ListenForGone(deck.DeckId);

        await MoveAsync(deck.DeckId, deck.Slide);

        (await gone.IdsAsync()).ShouldBe([asked.Id, asked.Id]);
        await ShouldBeLeftAsync(asked, 0);
        (await Client.GetAsync($"/api/decks/{deck.DeckId}/slides/{SLIDE}/response")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    [Category("bite")]
    public async Task Move_WhenAQuickWordCloudIsOpen_ShouldCloseItAndKeepItsWords()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();

        await MoveAsync(deck.DeckId, deck.Slide);

        await ShouldBeLeftAsync(asked, 1);
        (await SummariesAsync(deck.DeckId)).ShouldContain($"closed a quick poll on slide {SLIDE} with 1 answer");
    }

    [Test]
    public async Task Move_WhenAResultIsShowing_ShouldDismissIt()
    {
        var deck = await LiveDeckAsync();
        var asked = await ResultShowingAsync(deck);

        await MoveAsync(deck.DeckId, deck.Slide);

        (await RowAsync(asked.Id)).DismissedAt.ShouldNotBeNull();
        await ShouldBeLeftAsync(asked, 1);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task End_WhenItIsOpenOrShowing_ShouldCloseAndDismissIt(bool closed)
    {
        var deck = await LiveDeckAsync();
        var asked = closed ? await ResultShowingAsync(deck) : await AskAsync(deck, preset);
        if (!closed)
        {
            (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();
        }

        await using var gone = ListenForGone(deck.DeckId);

        (await Client.DeleteAsync($"/api/decks/{deck.DeckId}/live")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await gone.IdsAsync()).ShouldBe([asked.Id, asked.Id]);
        await ShouldBeLeftAsync(asked, 1);
    }

    // The start holds the quick poll lock and has read the position; the move's arrival waits for it, then closes the poll.
    [Test]
    public async Task Start_WhenThePresenterMovesBeforeItCommits_ShouldNotStayOpen()
    {
        var deck = await LiveDeckAsync();
        var tx = HoldTheNextTransaction();

        var start = StartAsync(deck.DeckId, new { slide = SLIDE, preset });
        await tx.EnteredAsync();
        LockGate.Arm(LiveKeys.QuickPollLock(deck.DeckId));
        var move = MoveAsync(deck.DeckId, deck.Slide);
        await LockGate.EnteredAsync();
        LockGate.Release();
        tx.Release();
        var view = await OpenViewAsync(await start);
        await move;

        var id = Guid.Parse(view.GetProperty("quick").GetProperty("id").GetString()!);
        (await RowAsync(id)).DismissedAt.ShouldNotBeNull();
        (await OpenRoundsAsync(id)).ShouldHaveSingleItem().ClosedAt.ShouldNotBeNull();
    }

    private async Task<Asked> ResultShowingAsync(SeededPoll deck)
    {
        var asked = await AskAsync(deck, preset);
        (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();
        await OpenViewAsync(await QuickAsync(asked, "close"));
        return asked;
    }
}
