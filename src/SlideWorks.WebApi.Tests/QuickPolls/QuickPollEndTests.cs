using System.Collections.Concurrent;
using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// The end of the talk (SW-619 C5): the cleanup runs before and again after the session is stored as ended, so nothing
// started in between stays open, and every ended round keeps its answers.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollEndTests : QuickPollLeavingFixture
{
    private readonly CommandHook _commands = new();

    // Holds End between its two cleanups, at the reactions it writes there.
    private Gate _between = new();

    private readonly RecordedSaves _saves = new();

    private FakeQuizRounds Quiz => Factory.Services.GetRequiredService<FakeQuizRounds>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        FakeQuizRounds.AddTo(services);
        services.AddSingleton<IQuickPollSaves>(_saves);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_commands));
        services.Decorate<IReactions>((_, inner) => new GatedReactions(inner, () => _between));
    }

    [SetUp]
    public void NewGate() => _between = new Gate();

    [TearDown]
    public void LetGo()
    {
        _commands.Before = null;
        Quiz.OnEndSession = null;
        _between.Release();
    }

    // Pressing End again does nothing once the session is ended, so what comes after a cleanup that throws is lost.
    [Test]
    public async Task End_WhenTheQuizsSecondCleanupFails_ShouldStillCloseTheQuickPollAndApplyTheSaves()
    {
        var deck = await LiveDeckAsync();
        var end = await EndHeldBetweenAsync(deck);
        var quickId = await StartedAsync(deck.DeckId);
        await AnswerAsync((await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem().Id, 1);
        Quiz.OnEndSession = _ => throw new InvalidOperationException("The quiz's cleanup failed.");

        _between.Release();
        (await end).ShouldBe(HttpStatusCode.InternalServerError);

        (await IsLiveAsync(deck.SessionId)).ShouldBeFalse();
        await ShouldBeClosedWithAsync(await RowAsync(quickId), 1);
        _saves.Applied.ShouldContain((deck.DeckId, deck.SessionId));
    }

    [Test]
    public async Task End_WhenAQuickPollIsOpen_ShouldCloseItWithItsAnswers()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 2);

        (await EndAsync(deck.DeckId)).ShouldBe(HttpStatusCode.NoContent);

        await ShouldBeClosedWithAsync(quick, 2);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
        (await SummariesAsync(deck.DeckId)).ShouldContain("closed a quick poll on slide 1 with 2 answers");
    }

    [Test]
    public async Task End_WhenAResultIsShowing_ShouldDismissIt()
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck);

        (await EndAsync(deck.DeckId)).ShouldBe(HttpStatusCode.NoContent);

        await ShouldBeClosedWithAsync(quick, 1);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    [Test]
    public async Task EndSession_WhenCalledAgain_ShouldDoNothing()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 1);
        await Arrivals.EndSessionAsync(deck.DeckId, deck.SessionId);
        await ShouldBeClosedWithAsync(quick, 1);
        var before = await SnapshotAsync(deck.DeckId);

        await Arrivals.EndSessionAsync(deck.DeckId, deck.SessionId);

        (await SnapshotAsync(deck.DeckId)).ShouldBe(before);
    }

    [Test]
    public async Task End_WhenAStartCommitsBetweenTheTwoCleanups_ShouldCloseItToo()
    {
        var deck = await LiveDeckAsync();
        var end = await EndHeldBetweenAsync(deck);

        var quickId = await StartedAsync(deck.DeckId);
        var round = (await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem();
        await AnswerAsync(round.Id, 2);
        _between.Release();
        (await end).ShouldBe(HttpStatusCode.NoContent);

        await ShouldBeClosedWithAsync(await RowAsync(quickId), 2);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quickId)]);
    }

    [Test]
    public async Task End_WhenANewRoundCommitsBetweenTheTwoCleanups_ShouldKeepBothRounds()
    {
        var deck = await LiveDeckAsync();
        var end = await EndHeldBetweenAsync(deck);

        var quickId = await StartedAsync(deck.DeckId);
        await AnswerAsync((await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem().Id, 1);
        await ViewAsync(await ActAsync(deck.DeckId, quickId, "close"));
        await ViewAsync(await ActAsync(deck.DeckId, quickId, "round"));
        await AnswerAsync((await RoundsAsync(deck.DeckId))[^1].Id, 2);
        _between.Release();
        (await end).ShouldBe(HttpStatusCode.NoContent);

        (await RowAsync(quickId)).DismissedAt.ShouldNotBeNull();
        (await RoundsAsync(deck.DeckId)).Select(r => (r.ClosedAt != null, r.Final?.Answered)).ShouldBe([(true, 1), (true, 2)]);
    }

    // The talk stays on, so End can be pressed again.
    [Test]
    public async Task End_WhenTheFirstCleanupFails_ShouldStayLiveAndCloseOnTheNextTry()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 1);
        FailTheNextActivityEntry();

        (await EndAsync(deck.DeckId)).ShouldBe(HttpStatusCode.InternalServerError);

        (await IsLiveAsync(deck.SessionId)).ShouldBeTrue();
        await ShouldBeOpenAsync(quick);

        (await EndAsync(deck.DeckId)).ShouldBe(HttpStatusCode.NoContent);
        await ShouldBeClosedWithAsync(quick, 1);
    }

    // Pressing End again would do nothing by now, so the end goes on and the cleanup is retried.
    [Test]
    public async Task End_WhenTheSecondCleanupFails_ShouldStillEndAndCloseItOnARetry()
    {
        var deck = await LiveDeckAsync();
        var end = await EndHeldBetweenAsync(deck);
        var quickId = await StartedAsync(deck.DeckId);
        await AnswerAsync((await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem().Id, 1);
        await JoinAsync(deck, guests: 3);
        FailTheNextActivityEntry();

        _between.Release();
        (await end).ShouldBe(HttpStatusCode.NoContent);

        (await SummariesAsync(deck.DeckId))[0].ShouldBe("ended live session");
        var quick = await RowAsync(quickId);
        await ShouldBeOpenAsync(quick);
        Clock.Advance(QuickPollArrivals.Retries[0]);
        await Told.WhenCalledAsync(deck.DeckId, 1);
        await ShouldBeClosedWithAsync(quick, 1);
        // The roster is closed and the request over by now: who was there is still right, and the app is named.
        (await RoundsAsync(deck.DeckId)).ShouldHaveSingleItem().JoinedAtClose.ShouldBe(3);
        (await DeckSeed.ActivityAsync(Client, deck.DeckId))[0].GetProperty("actor").GetString().ShouldBe("SlideWorks");
    }

    [Test]
    public async Task End_WhenAWordCloudsSecondCleanupFails_ShouldStoreWhoWasThereOnARetry()
    {
        var deck = await LiveDeckAsync();
        var end = await EndHeldBetweenAsync(deck);
        (await StartAsync(deck.DeckId, new { slide = SLIDE, preset = "cloud" })).EnsureSuccessStatusCode();
        Guid quickId;
        await using (var reading = Factory.Services.CreateAsyncScope())
        {
            quickId = (await reading.ServiceProvider.GetRequiredService<AppDbContext>().QuickPolls.SingleAsync(q => q.DeckId == deck.DeckId)).Id;
        }
        await JoinAsync(deck, guests: 3);
        FailTheNextActivityEntry();

        _between.Release();
        (await end).ShouldBe(HttpStatusCode.NoContent);
        // Subscribed after the failed try, so what arrives is the retry saying the word cloud is gone, after its commit.
        var gone = new TaskCompletionSource();
        using var subscription = Factory.Services.GetRequiredService<IAudienceEvents>().Subscribe(deck.DeckId, e =>
        {
            if (e is WordCloudTally { Quick.Dismissed: true })
            {
                gone.TrySetResult();
            }
            return Task.CompletedTask;
        });
        Clock.Advance(QuickPollArrivals.Retries[0]);
        (await Task.WhenAny(gone.Task, Task.Delay(TimeSpan.FromSeconds(30)))).ShouldBe(gone.Task);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var round = await db.OpenRounds.AsNoTracking()
            .SingleAsync(r => db.OpenResponses.Any(o => o.Id == r.OpenResponseId && o.QuickPollId == quickId));
        (round.ClosedAt != null, round.JoinedAtClose).ShouldBe((true, 3));
    }

    [Test]
    public async Task End_WhenTellingTheScreensFails_ShouldStillEndAndSayItOnARetry()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);
        RefusedGone[deck.DeckId] = true;

        (await EndAsync(deck.DeckId)).ShouldBe(HttpStatusCode.NoContent);

        (await IsLiveAsync(deck.SessionId)).ShouldBeFalse();
        Clock.Advance(QuickPollArrivals.Retries[0]);
        await Told.WhenCalledAsync(deck.DeckId, 1);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    private async Task JoinAsync(SeededPoll deck, int guests)
    {
        var roster = Factory.Services.GetRequiredService<IAudienceRoster>();
        for (var i = 0; i < guests; i++)
        {
            await roster.JoinAsync(deck.DeckId, deck.SessionId.ToString(), $"guest-{i}", $"{deck.DeckId}-{i}");
        }
    }

    // End, run up to the point after its first cleanup and before the session is stored as ended.
    private async Task<Task<HttpStatusCode>> EndHeldBetweenAsync(SeededPoll deck)
    {
        _between.Arm(deck.SessionId.ToString());
        var end = EndAsync(deck.DeckId);
        await _between.EnteredAsync();
        return end;
    }

    private async Task<HttpStatusCode> EndAsync(string deckId) => (await Client.DeleteAsync($"/api/decks/{deckId}/live")).StatusCode;

    private async Task<Guid> StartedAsync(string deckId)
        => Guid.Parse((await ViewAsync(await StartAsync(deckId))).GetProperty("quick").GetProperty("id").GetString()!);

    // The close is recorded inside the cleanup's transaction, after the round and the row are written.
    private void FailTheNextActivityEntry() => _commands.Before = sql =>
    {
        if (!sql.Contains("INSERT INTO \"ActivityEntries\"", StringComparison.Ordinal))
        {
            return Task.CompletedTask;
        }
        _commands.Before = null;
        throw new InvalidOperationException("The activity entry failed.");
    };

    private async Task<bool> IsLiveAsync(Guid sessionId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().AudienceSessions.AnyAsync(s => s.Id == sessionId && s.EndedAt == null);
    }

    private sealed class RecordedSaves : IQuickPollSaves
    {
        private readonly ConcurrentQueue<(string DeckId, Guid SessionId)> _applied = new();

        public IReadOnlyList<(string DeckId, Guid SessionId)> Applied => [.. _applied];

        public Task<QuickPollItem> SaveAsync(string deckId, Guid quickId, SaveQuickPoll save) => throw new NotSupportedException();

        public Task<QuickPollList> ListAsync(string deckId) => throw new NotSupportedException();

        public Task ApplyWaitingAsync(string deckId, Guid sessionId)
        {
            _applied.Enqueue((deckId, sessionId));
            return Task.CompletedTask;
        }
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
}
