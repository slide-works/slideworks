using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// Save as slide (SW-619 C9): where the slide goes and what it says, a save during the talk that waits for its end, and
// that one quick poll never becomes two slides.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollSaveTests : QuickPollKeepingFixture
{
    private readonly CommandHook _commands = new();

    // A gate holds one call, once, so each test has its own.
    private Gate _reactions = new();
    private Gate _waiting = new();
    private Gate _settings = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_commands));
        services.Decorate<IReactions>((_, inner) => new GatedReactions(inner, () => _reactions));
        services.AddScoped<IQuickPollSaves>(provider => new GatedSaves(ActivatorUtilities.CreateInstance<QuickPollSaves>(provider), () => _waiting));
    }

    [SetUp]
    public void NewGates() => (_reactions, _waiting, _settings) = (new Gate(), new Gate(), new Gate());

    [TearDown]
    public void LetGo()
    {
        _commands.Before = null;
        _reactions.Release();
        _waiting.Release();
        _settings.Release();
    }

    [TestCase(QuickPreset.YesNo, "poll", "live")]
    [TestCase(QuickPreset.Rating, "scales", "live")]
    [TestCase(QuickPreset.Number, "guess", "afterClose")]
    public async Task Save_WhenTheTalkIsOver_ShouldAddTheSlideAfterTheOneItWasAskedOn(QuickPreset preset, string layout, string results)
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck, preset, values: preset == QuickPreset.YesNo ? [0] : [4]);
        await EndTalkAsync(deck.DeckId);

        var item = await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        item.GetProperty("saved").GetString().ShouldBe("slide");
        item.GetProperty("savedSlide").GetInt32().ShouldBe(2);
        item.GetProperty("askedOn").GetInt32().ShouldBe(1);
        var slides = await SlidesAsync(deck.DeckId);
        slides.Select(s => s.GetProperty("layout").GetString()).ShouldBe(["quote", layout, "poll"]);
        var slots = slides[1].GetProperty("slots");
        slots.GetProperty("question").GetString().ShouldBe(QUESTION);
        var expected = JsonDocument.Parse(quick.SlotsJson).RootElement;
        foreach (var slot in expected.EnumerateObject())
        {
            slots.GetProperty(slot.Name).GetRawText().Replace(" ", "", StringComparison.Ordinal)
                .ShouldBe(slot.Value.GetRawText().Replace(" ", "", StringComparison.Ordinal), slot.Name);
        }
        var poll = await PollOfSlideAsync(deck.DeckId, 2);
        poll.ShouldBe((results, PollOpens.OnArrival));
        (await LatestActivityAsync(deck.DeckId)).ShouldBe("saved a quick poll as slide 2");
        var row = await RowAsync(quick.Id);
        (row.SavedSlideId, row.SaveRequestedAt, row.SaveQuestion).ShouldBe((await SlideIdAsync(deck.DeckId, 2), null, null));
    }

    [Test]
    public async Task Save_WhenTheTextsAreAtTheirLongest_ShouldKeepThemAndTheHiddenResults()
    {
        var deck = await LiveDeckAsync();
        var question = new string('W', 120);
        var options = new[] { new string('M', 60), "Spaces", "", "" };
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, QuickPreset.Abcd, options: options, hideResults: true);
        await RoundWithAsync(quick, 0);
        await EndTalkAsync(deck.DeckId);

        await ItemAsync(await SaveAsync(deck.DeckId, quick.Id, $"  {question}  "));

        var slots = (await SlidesAsync(deck.DeckId))[1].GetProperty("slots");
        slots.GetProperty("question").GetString().ShouldBe(question);
        slots.GetProperty("options").EnumerateArray().Select(o => o.GetString()).ShouldBe([new string('M', 60), "Spaces", "C", "D"]);
        (await PollOfSlideAsync(deck.DeckId, 2)).ShouldBe(("afterClose", PollOpens.OnArrival));
    }

    [Test]
    public async Task Save_WhenLive_ShouldAddTheSlideOnlyWhenTheTalkEnds()
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, question: QUESTION);
        await RoundWithAsync(quick, 0);

        var item = await ItemAsync(await SaveAsync(deck.DeckId, quick.Id, "Who would again?"));

        item.GetProperty("saved").GetString().ShouldBe("waiting");
        item.GetProperty("savedSlide").ValueKind.ShouldBe(JsonValueKind.Null);
        (await SlidesAsync(deck.DeckId)).Count.ShouldBe(2);
        Publisher.PublishedFor(deck.DeckId).ShouldHaveSingleItem();
        (await RowAsync(quick.Id)).SaveRequestedAt.ShouldNotBeNull();

        await EndTalkAsync(deck.DeckId);

        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", "poll Who would again?", $"poll {PollSeed.QUESTION}"]);
        var row = await RowAsync(quick.Id);
        (row.SavedSlideId, row.SaveRequestedAt, row.SaveQuestion).ShouldBe((await SlideIdAsync(deck.DeckId, 2), null, null));
        (await ListAsync(deck.DeckId)).GetProperty("polls")[0].GetProperty("saved").GetString().ShouldBe("slide");
    }

    [Test]
    public async Task Save_WhenThereIsNoQuestion_ShouldAskForOne()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck, question: null);
        var before = await SnapshotAsync(deck.DeckId);

        (await RefusalAsync(await SaveAsync(deck.DeckId, quick.Id, "  ")))
            .ShouldBe((HttpStatusCode.BadRequest, "question: type the question this slide asks"));
        (await RefusalAsync(await SaveAsync(deck.DeckId, quick.Id, new string('W', 121))))
            .ShouldBe((HttpStatusCode.BadRequest, "question: at most 120 characters"));

        (await SnapshotAsync(deck.DeckId)).ShouldBe(before);
        (await ItemAsync(await SaveAsync(deck.DeckId, quick.Id, QUESTION))).GetProperty("saved").GetString().ShouldBe("waiting");
    }

    // A pasted table cell brings a tab, a pasted paragraph a line break: the slide would refuse either at the end.
    [TestCase("Tabs\tor spaces?")]
    [TestCase("Two\nlines")]
    [TestCase("Two\u2028lines")]
    public async Task Save_WhenTheQuestionIsNotOneLine_ShouldBeRefused(string question)
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        var before = await SnapshotAsync(deck.DeckId);

        (await RefusalAsync(await SaveAsync(deck.DeckId, quick.Id, question)))
            .ShouldBe((HttpStatusCode.BadRequest, "question: no line breaks or control characters"));

        (await SnapshotAsync(deck.DeckId)).ShouldBe(before);
    }

    [Test]
    public async Task Save_WhenASlideWasMovedBetween_ShouldKeepTheOrderTheyWereAsked()
    {
        var deck = await LiveDeckAsync();
        var first = await AskedAsync(deck, question: "First?");
        var second = await AskedAsync(deck, question: "Second?");
        await EndTalkAsync(deck.DeckId);
        await ItemAsync(await SaveAsync(deck.DeckId, first.Id));
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            await DeckSeed.AddQuoteAsync(agent, deck.DeckId, "In between", position: 2);
        }

        await ItemAsync(await SaveAsync(deck.DeckId, second.Id));

        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", "quote", "poll First?", "poll Second?", $"poll {PollSeed.QUESTION}"]);
    }

    [Test]
    public async Task Save_WhenTheAskedOnSlideIsInAPart_ShouldPutTheSlideInIt()
    {
        var deck = await LiveDeckAsync();
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            await SlideCalls.OkAsync(agent, "set_parts", new { deck = deck.DeckId, parts = new[] { "Start", "Ship" } });
            var slide = (await SlideCalls.SlidesAsync(agent, deck.DeckId))[0];
            await SlideCalls.UpdateAsync(agent, deck.DeckId, 1, slide.GetProperty("revision").GetInt64(), slide.GetProperty("slots").GetRawText(), part: 2);
        }
        var quick = await AskedAsync(deck);
        await EndTalkAsync(deck.DeckId);

        await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        (await SlidesAsync(deck.DeckId))[1].GetProperty("part").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task Save_WhenAPersonAddsTheSlide_ShouldNameNoToolInTheActivity()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        await EndTalkAsync(deck.DeckId);

        await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        var added = (await DeckSeed.ActivityAsync(Client, deck.DeckId)).Take(2).ToList();
        added.Select(e => e.GetProperty("summary").GetString()).ShouldBe(["saved a quick poll as slide 2", "added slide 2 (poll)"]);
        added.Select(e => e.GetProperty("tool").GetString()).ShouldBe([null, null]);
    }

    [Test]
    public async Task Save_WhenTheRoundIsOpenOrNobodyAnswered_ShouldBeRefused()
    {
        var deck = await LiveDeckAsync();
        var unanswered = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, question: QUESTION);
        var round = await Quick.RoundAsync(unanswered.Id);

        (await RefusalAsync(await SaveAsync(deck.DeckId, unanswered.Id))).ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
        await Quick.CloseAsync(round.Id);
        (await RefusalAsync(await SaveAsync(deck.DeckId, unanswered.Id))).ShouldBe((HttpStatusCode.Conflict, "no_answers"));
        (await RefusalAsync(await SaveAsync(deck.DeckId, Guid.NewGuid()))).ShouldBe((HttpStatusCode.NotFound, "Quick poll not found"));

        await EndTalkAsync(deck.DeckId);
        (await ListAsync(deck.DeckId)).GetProperty("polls").GetArrayLength().ShouldBe(0);
        (await SlidesAsync(deck.DeckId)).Count.ShouldBe(2);
    }

    [Test]
    public async Task Save_WhenAlreadySaved_ShouldBeRefused()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        (await RefusalAsync(await SaveAsync(deck.DeckId, quick.Id))).ShouldBe((HttpStatusCode.Conflict, "already_saved"));
        await EndTalkAsync(deck.DeckId);
        (await RefusalAsync(await SaveAsync(deck.DeckId, quick.Id))).ShouldBe((HttpStatusCode.Conflict, "already_saved"));

        (await SlidesAsync(deck.DeckId)).Count.ShouldBe(3);
    }

    [Test]
    public async Task Save_WhenTheSavedSlideWasDeleted_ShouldAddItAgain()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));
        await EndTalkAsync(deck.DeckId);

        await DeleteSlideAsync(deck.DeckId, 2);
        var listed = (await ListAsync(deck.DeckId)).GetProperty("polls")[0];
        (listed.GetProperty("saved").GetString(), listed.GetProperty("savedSlide").ValueKind).ShouldBe(("none", JsonValueKind.Null));

        var item = await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        item.GetProperty("savedSlide").GetInt32().ShouldBe(2);
        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", $"poll {QUESTION}", $"poll {PollSeed.QUESTION}"]);
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task Save_WhenSeveralComeFromOneSlide_ShouldKeepTheOrderTheyWereAsked(bool duringTheTalk)
    {
        var deck = await LiveDeckAsync();
        var first = await AskedAsync(deck, question: "First?");
        var second = await AskedAsync(deck, question: "Second?");
        var third = await AskedAsync(deck, question: "Third?");
        if (!duringTheTalk)
        {
            await EndTalkAsync(deck.DeckId);
        }

        foreach (var quick in new[] { third, first, second })
        {
            await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));
        }
        if (duringTheTalk)
        {
            await EndTalkAsync(deck.DeckId);
        }

        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", "poll First?", "poll Second?", "poll Third?", $"poll {PollSeed.QUESTION}"]);
    }

    [Test]
    public async Task Save_WhenTheAskedOnSlideWasDeleted_ShouldGoToItsNumber()
    {
        var deck = await LiveDeckAsync();
        var first = await AskedAsync(deck, question: "First?");
        var second = await AskedAsync(deck, question: "Second?");
        await DeleteSlideAsync(deck.DeckId, 1);
        await EndTalkAsync(deck.DeckId);

        var item = await ItemAsync(await SaveAsync(deck.DeckId, first.Id));
        await ItemAsync(await SaveAsync(deck.DeckId, second.Id));

        (item.GetProperty("askedOn").GetInt32(), item.GetProperty("savedSlide").GetInt32()).ShouldBe((1, 1));
        (await DeckAsync(deck.DeckId)).ShouldBe(["poll First?", "poll Second?", $"poll {PollSeed.QUESTION}"]);
    }

    [Test]
    public async Task Save_WhenTheDeckIsShorterThanTheAskedNumber_ShouldGoToTheEnd()
    {
        var deck = await LiveDeckAsync();
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            await DeckSeed.AddQuoteAsync(agent, deck.DeckId, "Ask early");
            await DeckSeed.AddQuoteAsync(agent, deck.DeckId, "Ask often");
        }
        var quick = await AskedAsync(deck, slide: 4);
        await DeleteSlideAsync(deck.DeckId, 4);
        await DeleteSlideAsync(deck.DeckId, 3);
        await EndTalkAsync(deck.DeckId);

        (await ItemAsync(await SaveAsync(deck.DeckId, quick.Id))).GetProperty("savedSlide").GetInt32().ShouldBe(3);
    }

    [Test]
    public async Task Save_WhenSomeoneElseEndsTheTalk_ShouldStillAddTheSlide()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));
        using var alex = ClientFor(TestUser.Alex);
        await ItemAsync(await Client.PutAsJsonAsync(
            $"/api/decks/{deck.DeckId}/sharing", new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access = "write" } } }));

        (await alex.DeleteAsync($"/api/decks/{deck.DeckId}/live")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", $"poll {QUESTION}", $"poll {PollSeed.QUESTION}"]);
        var newest = (await DeckSeed.ActivityAsync(Client, deck.DeckId))
            .First(e => e.GetProperty("summary").GetString() == "saved a quick poll as slide 2");
        newest.GetProperty("actor").GetString().ShouldBe(TestUser.Alex.Name);
    }

    // A template lists none of the live room's layouts, and a slide of one outside a list is kept, as add_slide keeps it.
    [Test]
    public async Task Save_WhenTheTemplateDoesNotListTheLayout_ShouldStillAddTheSlide()
    {
        var deck = await LiveDeckAsync();
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs))
        {
            var template = new Core.Look.TemplateCatalogue().All.First(t => !t.IsDefault && !t.Layouts.Contains("guess"));
            await SlideCalls.OkAsync(agent, "set_look", new { deck = deck.DeckId, template = template.Name });
        }
        var quick = await AskedAsync(deck, QuickPreset.Number, values: [38]);
        await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        await EndTalkAsync(deck.DeckId);

        (await SlidesAsync(deck.DeckId))[1].GetProperty("layout").GetString().ShouldBe("guess");
    }

    [TestCase("INSERT INTO \"Slides\"")]
    [TestCase("INSERT INTO \"ActivityEntries\"")]
    public async Task End_WhenAWaitingSaveFails_ShouldStillEndTheTalk(string failing)
    {
        var deck = await LiveDeckAsync();
        var first = await AskedAsync(deck, question: "First?");
        var second = await AskedAsync(deck, question: "Second?");
        await ItemAsync(await SaveAsync(deck.DeckId, first.Id, "Typed?"));
        await ItemAsync(await SaveAsync(deck.DeckId, second.Id));
        var failed = false;
        _commands.Before = sql =>
        {
            if (failed || !sql.Contains(failing, StringComparison.Ordinal))
            {
                return Task.CompletedTask;
            }
            failed = true;
            throw new InvalidOperationException("The save failed.");
        };

        await EndTalkAsync(deck.DeckId);

        failed.ShouldBeTrue();
        (await IsLiveAsync(deck.SessionId)).ShouldBeFalse();
        (await LatestActivityAsync(deck.DeckId)).ShouldBe("ended live session");
        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", "poll Second?", $"poll {PollSeed.QUESTION}"]);
        var row = await RowAsync(first.Id);
        (row.SavedSlideId, row.SaveRequestedAt, row.SaveQuestion).ShouldBe((null, null, null));
        (await ItemAsync(await SaveAsync(deck.DeckId, first.Id))).GetProperty("savedSlide").GetInt32().ShouldBe(2);
    }

    // The save lands between the end's cleanup and the end being stored: it is marked, and the end adds it.
    [Test]
    public async Task Save_WhenTheEndIsNotStoredYet_ShouldMakeOneSlide()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        _reactions.Arm(deck.SessionId.ToString());
        var end = EndTalkAsync(deck.DeckId);
        await _reactions.EnteredAsync();

        var item = await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));
        _reactions.Release();
        await end;

        item.GetProperty("saved").GetString().ShouldBe("waiting");
        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", $"poll {QUESTION}", $"poll {PollSeed.QUESTION}"]);
    }

    // The end is stored and the waiting saves are not collected yet: the save adds the slide itself, marked or not, and
    // the end then finds nothing waiting.
    [TestCase(false)]
    [TestCase(true)]
    public async Task Save_WhenTheWaitingSavesAreNotCollectedYet_ShouldMakeOneSlide(bool marked)
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        if (marked)
        {
            await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));
        }
        _waiting.Arm(deck.SessionId.ToString());
        var end = EndTalkAsync(deck.DeckId);
        await _waiting.EnteredAsync();

        var save = await SaveAsync(deck.DeckId, quick.Id);
        _waiting.Release();
        await end;

        save.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", $"poll {QUESTION}", $"poll {PollSeed.QUESTION}"]);
    }

    // The end's cleanup failed and is being retried: the poll has a new round still open and a save that was marked before
    // it. The save is applied by its mark, and a save meanwhile is refused.
    [Test]
    public async Task End_WhenAMarkedPollIsStillOpen_ShouldStillAddItsSlide()
    {
        var deck = await LiveDeckAsync();
        var marked = await AskedAsync(deck);
        await ItemAsync(await SaveAsync(deck.DeckId, marked.Id));
        _waiting.Arm(deck.SessionId.ToString());
        var end = EndTalkAsync(deck.DeckId);
        await _waiting.EnteredAsync();
        await Quick.RoundAsync(marked.Id);

        (await RefusalAsync(await SaveAsync(deck.DeckId, marked.Id))).ShouldBe((HttpStatusCode.Conflict, "wrong_phase"));
        _waiting.Release();
        await end;

        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", $"poll {QUESTION}", $"poll {PollSeed.QUESTION}"]);
        (await RowAsync(marked.Id)).SaveRequestedAt.ShouldBeNull();
    }

    // As when the instance stops between the end being stored and the slide being added: the mark is left on an ended talk.
    [Test]
    public async Task Save_WhenAMarkIsLeftOnAnEndedTalk_ShouldAddTheSlide()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        await EndTalkAsync(deck.DeckId);
        await Quick.RequestSaveAsync(quick.Id, "Marked?");
        (await ListAsync(deck.DeckId)).GetProperty("polls")[0].GetProperty("saved").GetString().ShouldBe("none");

        var item = await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));

        item.GetProperty("saved").GetString().ShouldBe("slide");
        (await DeckAsync(deck.DeckId)).ShouldBe(["quote", "poll Marked?", $"poll {PollSeed.QUESTION}"]);
        var row = await RowAsync(quick.Id);
        (row.SaveRequestedAt, row.SaveQuestion).ShouldBe((null, null));
    }

    // Both passed the first check: the second look, inside the slide's write, is what stops the second slide.
    // Also with a mark left on the ended talk, which refuses neither of them at the first check.
    [TestCase(false)]
    [TestCase(true)]
    public async Task Save_WhenTwoComeAtOnce_ShouldMakeOneSlide(bool marked)
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        await EndTalkAsync(deck.DeckId);
        if (marked)
        {
            await Quick.RequestSaveAsync(quick.Id, "Marked?");
        }
        // Held where a save has checked and is about to write the slide.
        _settings.Arm(deck.DeckId);
        // The read of the poll's results setting. SQLite quotes the alias and Postgres doesn't.
        _commands.Before = sql => sql.Replace("\"p\"", "p", StringComparison.Ordinal).StartsWith("SELECT p.\"Results\"", StringComparison.Ordinal)
            ? _settings.PassAsync(deck.DeckId)
            : Task.CompletedTask;
        var held = SaveAsync(deck.DeckId, quick.Id);
        await _settings.EnteredAsync();

        await ItemAsync(await SaveAsync(deck.DeckId, quick.Id));
        _settings.Release();

        (await RefusalAsync(await held)).ShouldBe((HttpStatusCode.Conflict, "already_saved"));
        (await SlidesAsync(deck.DeckId)).Count.ShouldBe(3);
    }

    private async Task<(string Results, PollOpens Opens)> PollOfSlideAsync(string deckId, int slide)
    {
        var slideId = await SlideIdAsync(deckId, slide);
        await using var scope = Factory.Services.CreateAsyncScope();
        var poll = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Polls.AsNoTracking().SingleAsync(p => p.SlideId == slideId);
        return (JsonSerializer.Serialize(poll.Results).Trim('"'), poll.Opens);
    }

    private async Task<Guid> SlideIdAsync(string deckId, int slide)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Slides
            .Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1)
            .Select(s => s.Id)
            .SingleAsync();
    }

    private sealed class GatedReactions(IReactions inner, Func<Gate> gate) : IReactions
    {
        public Task<ReactionResult> TapAsync(string code, string guestId, string? emoji) => inner.TapAsync(code, guestId, emoji);

        public Task<ReactionCounts> TotalsAsync(Guid sessionId) => inner.TotalsAsync(sessionId);

        public async Task EndSessionAsync(Guid sessionId)
        {
            await gate().PassAsync(sessionId.ToString());
            await inner.EndSessionAsync(sessionId);
        }
    }

    private sealed class GatedSaves(IQuickPollSaves inner, Func<Gate> gate) : IQuickPollSaves
    {
        public Task<QuickPollItem> SaveAsync(string deckId, Guid quickId, SaveQuickPoll save) => inner.SaveAsync(deckId, quickId, save);

        public Task<QuickPollList> ListAsync(string deckId) => inner.ListAsync(deckId);

        public async Task ApplyWaitingAsync(string deckId, Guid sessionId)
        {
            await gate().PassAsync(sessionId.ToString());
            await inner.ApplyWaitingAsync(deckId, sessionId);
        }
    }
}
