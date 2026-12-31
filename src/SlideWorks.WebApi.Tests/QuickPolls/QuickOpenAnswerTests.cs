using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// Guests' words and short texts to a quick word cloud or short text started through the route (SW-619 C11), hiding them,
// and the real views and activity against quickOpen in src/contracts/screens/quick-polls.json.
[TestFixture]
[CancelAfter(60000)]
public class QuickOpenAnswerTests : QuickOpenFixture
{
    private const int ROOM = 40;

    [Test]
    public async Task Send_WhenAQuickWordCloudIsOpen_ShouldStoreTheWords()
    {
        var shown = await SendsAndShowsAsync("cloud", "mineWords");

        shown.ShouldContain("Calm");
    }

    [Test]
    public async Task Send_WhenAQuickShortTextIsOpen_ShouldStoreTheText()
    {
        var shown = await SendsAndShowsAsync("text", "mineText");

        shown.ShouldContain("Calm");
    }

    [TestCase("cloud")]
    [TestCase("text")]
    [Category("bite")]
    public async Task Send_WhenTheRoundIsClosed_ShouldBeRefused(string preset)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var (first, late) = (await JoinedGuestAsync(deck), await JoinedGuestAsync(deck));
        (await SendAsync(asked, first, asked.Round)).EnsureSuccessStatusCode();
        await OpenViewAsync(await QuickAsync(asked, "close"));

        var refusal = await RefusalAsync(await SendAsync(asked, late, asked.Round, "Late", revision: 2));

        refusal.ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
        (await EntriesAsync(asked.Id)).ShouldHaveSingleItem().GuestId.ShouldBe(first);
    }

    [TestCase("cloud")]
    [TestCase("text")]
    [Category("bite")]
    public async Task Send_WhenManyGuestsSendAtTheSameRevisionAtOnce_ShouldStoreAndCountEveryOne(string preset)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var guests = new List<string>();
        for (var i = 0; i < ROOM; i++)
        {
            guests.Add(await JoinedGuestAsync(deck));
        }

        var responses = await Task.WhenAll(guests.Select(guest => SendAsync(asked, guest, asked.Round)));

        responses.Select(r => r.StatusCode).ShouldAllBe(status => status == HttpStatusCode.OK);
        (await EntriesAsync(asked.Id)).Select(e => e.GuestId).Order().ShouldBe(guests.Order());
        (await OpenViewAsync(await QuickAsync(asked, "close"))).GetProperty("guests").GetInt32().ShouldBe(ROOM);
        (await LatestActivityAsync(deck.DeckId)).ShouldBe($"closed a quick poll on slide {SLIDE} with {ROOM} answers");
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Send_WhenAGuestChangesTheAnswerWhileOthersSend_ShouldKeepOnlyTheLast(string preset)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var changer = await JoinedGuestAsync(deck);
        var others = new List<string>();
        for (var i = 0; i < 10; i++)
        {
            others.Add(await JoinedGuestAsync(deck));
        }
        (await SendAsync(asked, changer, asked.Round, "First")).EnsureSuccessStatusCode();

        var responses = await Task.WhenAll(others.Select(guest => SendAsync(asked, guest, asked.Round))
            .Append(SendAsync(asked, changer, asked.Round, "Last")));

        responses.Select(r => r.StatusCode).ShouldAllBe(status => status == HttpStatusCode.OK);
        var entries = await EntriesAsync(asked.Id);
        entries.Count.ShouldBe(others.Count + 1);
        entries.Single(e => e.GuestId == changer).Text.ShouldBe("Last");
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Send_WhenItNamesAnEarlierRoundOfTheSameQuickPoll_ShouldBeRefused(string preset)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var (first, late) = (await JoinedGuestAsync(deck), await JoinedGuestAsync(deck));
        (await SendAsync(asked, first, asked.Round)).EnsureSuccessStatusCode();
        await OpenViewAsync(await QuickAsync(asked, "close"));
        await OpenViewAsync(await QuickAsync(asked, "round"));

        var refusal = await RefusalAsync(await SendAsync(asked, late, asked.Round, "Late"));

        refusal.ShouldBe((HttpStatusCode.Conflict, "stale"));
        (await EntriesAsync(asked.Id)).ShouldHaveSingleItem().GuestId.ShouldBe(first);
    }

    [TestCase("cloud", "close")]
    [TestCase("text", "close")]
    [TestCase("cloud", "back")]
    [TestCase("text", "back")]
    [TestCase("cloud", "move")]
    [TestCase("text", "move")]
    [TestCase("cloud", "replaced")]
    [TestCase("text", "replaced")]
    public async Task Send_WhenTheQuickPollHasBeenDismissed_ShouldBeRefusedAsTheWrongPhase(string preset, string by)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var guest = await JoinedGuestAsync(deck);
        await DismissAsync(asked, by);

        var refusal = await RefusalAsync(await SendAsync(asked, guest, asked.Round));

        refusal.ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
    }

    [TestCase("hide")]
    [TestCase("restore")]
    public async Task Hide_WhenTheQuickPollIsGoneWithNothingInItsPlace_ShouldBeRefusedAsTheWrongPhase(string action)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, "cloud");
        (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();
        await OpenViewAsync(await QuickAsync(asked, "close"));
        await OpenViewAsync(await QuickAsync(asked, "back"));

        var refusal = await RefusalAsync(await Client.PostAsJsonAsync(
            $"/api/decks/{deck.DeckId}/slides/{SLIDE}/response/entries/1/{action}", new { round = asked.Round }));

        refusal.ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
        (await EntriesAsync(asked.Id)).ShouldHaveSingleItem().HiddenAt.ShouldBeNull();
    }

    // The answer has been checked against the open round and not yet written when the close commits.
    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Send_WhenTheCloseCommitsFirst_ShouldBeRefused(string preset)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var guest = await JoinedGuestAsync(deck);
        var held = HoldTheNextTransaction();

        var sending = SendAsync(asked, guest, asked.Round);
        await held.EnteredAsync();
        await OpenViewAsync(await QuickAsync(asked, "close"));
        held.Release();

        (await RefusalAsync(await sending)).ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
        (await EntriesAsync(asked.Id)).ShouldBeEmpty();
    }

    // The close is on its way and not yet in its transaction when the answer commits.
    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Close_WhenAnAnswerCommitsFirst_ShouldCountAndKeepIt(string preset)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var guest = await JoinedGuestAsync(deck);
        var held = HoldTheNextTransaction();

        var closing = QuickAsync(asked, "close");
        await held.EnteredAsync();
        (await SendAsync(asked, guest, asked.Round)).EnsureSuccessStatusCode();
        held.Release();

        var view = await OpenViewAsync(await closing);
        view.GetProperty("entries").GetArrayLength().ShouldBe(1);
        view.GetProperty("quick").GetProperty("dismissed").GetBoolean().ShouldBeFalse();
        (await LatestActivityAsync(deck.DeckId)).ShouldBe($"closed a quick poll on slide {SLIDE} with 1 answer");
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Send_WhenTheTalkEndsFirst_ShouldBeRefused(string preset)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var guest = await JoinedGuestAsync(deck);
        var held = HoldTheNextTransaction();

        var sending = SendAsync(asked, guest, asked.Round);
        await held.EnteredAsync();
        (await Client.DeleteAsync($"/api/decks/{deck.DeckId}/live")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        held.Release();

        (await sending).IsSuccessStatusCode.ShouldBeFalse();
        (await EntriesAsync(asked.Id)).ShouldBeEmpty();
        await ShouldBeLeftAsync(asked, 0);
    }

    [Test]
    public async Task Hide_WhenTheRoundIsClosedAndReadAgain_ShouldStayHidden()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, "cloud");
        (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();
        (await HideAsync(asked, asked.Round)).EnsureSuccessStatusCode();

        await OpenViewAsync(await QuickAsync(asked, "close"));

        (await ShownAsync(asked)).GetProperty("entries")[0].GetProperty("hidden").GetBoolean().ShouldBeTrue();
    }

    [TestCase("round")]
    [TestCase("back")]
    public async Task Hide_WhenTheRoundHasBeenReplaced_ShouldChangeNothingInTheNewOne(string replacedBy)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, "cloud");
        var guest = await JoinedGuestAsync(deck);
        (await SendAsync(asked, guest, asked.Round)).EnsureSuccessStatusCode();
        await OpenViewAsync(await QuickAsync(asked, "close"));
        var (next, round) = (asked, "");
        if (replacedBy == "round")
        {
            round = (await OpenViewAsync(await QuickAsync(asked, "round"))).GetProperty("round").GetString()!;
        }
        else
        {
            await OpenViewAsync(await QuickAsync(asked, "back"));
            next = await AskAsync(deck, "cloud");
            round = next.Round;
        }
        (await SendAsync(next, guest, round)).EnsureSuccessStatusCode();

        var refusal = await RefusalAsync(await HideAsync(asked, asked.Round));

        refusal.ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
        (await EntriesAsync(next.Id)).ShouldNotBeEmpty();
        (await EntriesAsync(next.Id)).ShouldAllBe(e => e.HiddenAt == null);
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Activity_WhenTheRoundOpensAndCloses_ShouldMatchTheSamples(string preset)
    {
        var deck = await LiveDeckAsync();
        var sample = Sample($"{preset}.activity.open");
        var asked = await AskAsync(deck, preset, sample.GetProperty("question").GetString());

        await ActivityShouldMatchAsync(deck, asked.Round, sample);
        (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();
        await OpenViewAsync(await QuickAsync(asked, "close"));
        await ActivityShouldMatchAsync(deck, asked.Round, Sample($"{preset}.activity.closed"));
        var second = (await OpenViewAsync(await QuickAsync(asked, "round"))).GetProperty("round").GetString()!;
        second.ShouldNotBe(asked.Round);
        await ActivityShouldMatchAsync(deck, second, Sample($"{preset}.activity.newRound"));
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Activity_WhenNoQuestionWasTyped_ShouldMatchTheBlankSample(string preset)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);

        var blank = Sample($"{preset}.activity.blank");

        blank.GetProperty("question").GetString().ShouldBeEmpty();
        await ActivityShouldMatchAsync(deck, asked.Round, blank);
    }

    // Back, and a close with nothing sent, answer from the row: the slide's route is 404 by then.
    [TestCase("cloud", "back")]
    [TestCase("text", "back")]
    [TestCase("cloud", "close")]
    [TestCase("text", "close")]
    public async Task Act_WhenItDismisses_ShouldAnswerTheShapeOfTheDismissedSample(string preset, string action)
    {
        var sample = Sample($"{preset}.views.dismissed.open");
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset, sample.GetProperty("question").GetString());
        if (action == "back")
        {
            (await SendAsync(asked, await JoinedGuestAsync(deck), asked.Round)).EnsureSuccessStatusCode();
            await OpenViewAsync(await QuickAsync(asked, "close"));
        }

        var view = await OpenViewAsync(await QuickAsync(asked, action));

        Names(view).ShouldBe(Names(sample));
        Names(view.GetProperty("quick")).ShouldBe(Names(sample.GetProperty("quick")));
        foreach (var name in new[] { "kind", "phase", "number", "results", "opens", "revealed", "question" })
        {
            view.GetProperty(name).GetRawText().ShouldBe(sample.GetProperty(name).GetRawText(), name);
        }
        foreach (var name in new[] { "preset", "typed", "small", "dismissed", "saved" })
        {
            view.GetProperty("quick").GetProperty(name).GetRawText().ShouldBe(sample.GetProperty("quick").GetProperty(name).GetRawText(), name);
        }
    }

    // Each leaves nothing of the first quick poll on screen: an empty close, Back, a move away, or another one started.
    private async Task DismissAsync(Asked asked, string by)
    {
        if (by == "move")
        {
            await MoveAsync(asked.Deck.DeckId, asked.Deck.Slide);
            return;
        }
        if (by == "back")
        {
            // Back leaves a result, so there has to be one.
            (await SendAsync(asked, await JoinedGuestAsync(asked.Deck), asked.Round)).EnsureSuccessStatusCode();
        }
        await OpenViewAsync(await QuickAsync(asked, "close"));
        if (by == "back")
        {
            await OpenViewAsync(await QuickAsync(asked, "back"));
        }
        if (by == "replaced")
        {
            await AskAsync(asked.Deck, asked.Preset);
        }
    }

    // A word's number is its rank by count, so by the time Hide arrives it can name another word.
    [TestCase("hide")]
    [TestCase("restore")]
    public async Task Hide_WhenTheWordsHaveChangedPlaces_ShouldFindTheWordByItsText(string action)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, "cloud");
        await SendsAsync(asked, "Curious", "Curious", "Unsure");
        var seen = await WordsAsync(asked);
        seen.ShouldBe([("Curious", 1, false), ("Unsure", 2, false)]);
        if (action == "restore")
        {
            (await ChangeWordAsync(asked, "hide", number: 1, "Curious")).EnsureSuccessStatusCode();
        }
        await SendsAsync(asked, "Unsure", "Unsure");

        (await ChangeWordAsync(asked, action, number: 1, "Curious")).EnsureSuccessStatusCode();

        (await EntriesAsync(asked.Id)).Where(e => e.HiddenAt != null).Select(e => e.Text)
            .ShouldBe(action == "hide" ? ["Curious", "Curious"] : []);
    }

    // Near spellings are counted as one word, shown as the first of them was sent. The second guest's "color" is stored
    // under that word's key.
    [TestCase("Colour")]
    [TestCase(" COLOUR ")]
    public async Task Hide_WhenTheWordHasAnotherSpelling_ShouldHideThemAll(string text)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, "cloud");
        await SendsAsync(asked, "Colour", "color", "Shape", "Shape", "Shape");

        (await WordsAsync(asked)).ShouldBe([("Shape", 1, false), ("Colour", 2, false)]);
        // Number 1 is the other word.
        (await ChangeWordAsync(asked, "hide", number: 1, text)).EnsureSuccessStatusCode();

        (await EntriesAsync(asked.Id)).Where(e => e.HiddenAt != null).Select(e => e.Text).ShouldBe(["Colour", "Colour"]);
    }

    [Test]
    public async Task Hide_WhenTheWordIsNoLongerThere_ShouldBeRefusedAndHideNothing()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, "cloud");
        await SendsAsync(asked, "Curious");

        var refusal = await RefusalAsync(await ChangeWordAsync(asked, "hide", number: 1, "Unsure"));

        refusal.ShouldBe((HttpStatusCode.NotFound, "no_entry"));
        (await EntriesAsync(asked.Id)).ShouldHaveSingleItem().HiddenAt.ShouldBeNull();
    }

    // A short text's number is its guest's, so it is not looked for by text.
    [Test]
    public async Task Hide_WhenAShortTextIsNamedWithText_ShouldGoByItsNumber()
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, "text");
        await SendsAsync(asked, "First", "Second");

        (await ChangeWordAsync(asked, "hide", number: 2, "First")).EnsureSuccessStatusCode();

        (await EntriesAsync(asked.Id)).Where(e => e.HiddenAt != null).Select(e => e.Text).ShouldBe(["Second"]);
    }

    // One new guest for each text, in this order.
    private async Task SendsAsync(Asked asked, params string[] texts)
    {
        foreach (var text in texts)
        {
            (await SendAsync(asked, await JoinedGuestAsync(asked.Deck), asked.Round, text)).EnsureSuccessStatusCode();
            Clock.Advance(TimeSpan.FromSeconds(1));
        }
    }

    private async Task<IReadOnlyList<(string?, int, bool)>> WordsAsync(Asked asked)
        => [.. (await ShownAsync(asked)).GetProperty("entries").EnumerateArray()
            .Select(e => (e.GetProperty("text").GetString(), e.GetProperty("number").GetInt32(), e.GetProperty("hidden").GetBoolean()))];

    private Task<HttpResponseMessage> ChangeWordAsync(Asked asked, string action, int number, string text)
        => Client.PostAsJsonAsync($"/api/decks/{asked.Deck.DeckId}/slides/{SLIDE}/response/entries/{number}/{action}", new { round = asked.Round, text });

    private async Task<string> SendsAndShowsAsync(string preset, string mine)
    {
        var deck = await LiveDeckAsync();
        var asked = await AskAsync(deck, preset);
        var guest = await JoinedGuestAsync(deck);

        var poll = await AsGuestAsync(HttpMethod.Get, $"/api/join/{deck.Code}/poll", guest);

        var response = await SendAsync(asked, guest, asked.Round);

        // The phone learns from its poll view that a round is open, and which card to draw.
        var activity = JsonDocument.Parse(await poll.Content.ReadAsStringAsync()).RootElement.GetProperty("activity");
        (activity.GetProperty("round").GetString(), activity.GetProperty("phase").GetString(), activity.GetProperty("quick").GetProperty("preset").GetString())
            .ShouldBe((asked.Round, "open", preset));
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        (await EntriesAsync(asked.Id)).ShouldHaveSingleItem().Text.ShouldBe("Calm");
        var read = await AsGuestAsync(HttpMethod.Get, $"/api/join/{deck.Code}/slides/{SLIDE}/response", guest);
        return JsonDocument.Parse(await read.Content.ReadAsStringAsync()).RootElement.GetProperty(mine).GetRawText();
    }

    private async Task ActivityShouldMatchAsync(SeededPoll deck, string round, JsonElement sample)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var activity = await scope.ServiceProvider.GetRequiredService<IQuickPollActivity>().ActivityAsync(deck.DeckId, deck.SessionId, SLIDE);
        var actual = JsonSerializer.SerializeToNode(activity.ShouldNotBeNull(), JsonSerializerOptions.Web)!.AsObject();
        actual["round"]!.GetValue<string>().ShouldBe(round);
        var expected = JsonNode.Parse(sample.GetRawText())!.AsObject();
        actual["round"] = expected["round"]!.DeepClone();
        JsonNode.DeepEquals(actual, expected).ShouldBeTrue($"expected {expected.ToJsonString()} but was {actual.ToJsonString()}");
    }

    private static IEnumerable<string> Names(JsonElement element) => element.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal).ToArray();

    // A sample under quickOpen by its dotted path.
    private static JsonElement Sample(string path)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "quick-polls.json")));
        return path.Split('.').Aggregate(document.RootElement.GetProperty("quickOpen"), (element, name) => element.GetProperty(name)).Clone();
    }
}
