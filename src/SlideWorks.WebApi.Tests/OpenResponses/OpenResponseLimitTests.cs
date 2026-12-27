using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.OpenResponses;

// The time limit on word-cloud and open-text slides: opening sets the clock, a round closes when its time is up, an answer
// counts when its request arrived in time, and the presenter can add ten seconds. The deadlines are run by calling the source; any instance's own deadline service may run them too, so nothing
// here depends on which of them closes a round.
[TestFixture]
[CancelAfter(60000)]
public class OpenResponseLimitTests : ApiTestFixture
{
    private const int SLIDE = 2;
    private const int LIMIT_SECONDS = 30;
    private const string WORD_CLOUD = "word-cloud";
    private const string OPEN_TEXT = "open-text";
    private readonly FailingRoundWrite _failing = new();
    private readonly FailingPublisher _publisher = new();
    private CapturingLoggerProvider _sourceLog = null!;
    private readonly AdvanceOnSubmit _slow = new();
    private readonly AdvisoryLockWatch _locks = new();
    private readonly SecondTransactionWatch _starts = new();
    private readonly WriteHold _roundUpdate = new(WriteHold.Writes("UPDATE", "OpenRounds"));

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeRoundDeadlines.AddTo(services);
        _sourceLog = CapturingLoggerProvider.Replace<OpenResponseDeadlineSource>(services);
        services.AddSingleton<IWordCloudPublisher>(provider => _publisher.Wrap(ActivatorUtilities.CreateInstance<WordCloudPublisher>(provider)));
        services.ConfigureAppDbContext(options => options.AddInterceptors(_failing, _slow, _locks, _starts, _roundUpdate));
    };

    private FakeRoundDeadlines Deadlines => Factory.Services.GetRequiredService<FakeRoundDeadlines>();

    private IRoundDeadlineSource Source => Factory.Services.GetServices<IRoundDeadlineSource>().OfType<OpenResponseDeadlineSource>().Single();

    // Rounds one test leaves open would be closed by the deadline service during a later one, which watches writes.
    [TearDown]
    public async Task CloseLeftoverRoundsAsync()
    {
        _failing.Disarm();
        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenRounds.Where(r => r.ClosedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(r => r.ClosedAt, Clock.GetUtcNow()));
    }

    [TestCase(WORD_CLOUD, "wordCloud")]
    [TestCase(OPEN_TEXT, "openText")]
    public async Task Run_WhenTimeIsUp_ShouldCloseTheRound(string layout, string eventType)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var changes = Deadlines.Changes;
        var opened = await OpenAsync(live);
        var openChanges = Deadlines.Changes - changes;
        var closesAt = Clock.GetUtcNow().AddSeconds(LIMIT_SECONDS);
        await using var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await owner.Connection.InvokeAsync("WatchAudience", live.DeckId);
        var next = await Source.NextAsync();

        Clock.Advance(closesAt + TimeSpan.FromMilliseconds(499) - Clock.GetUtcNow());
        await Source.RunDueAsync(Clock.GetUtcNow());
        var early = await RoundAsync(opened);
        Clock.Advance(TimeSpan.FromMilliseconds(1));
        await Source.RunDueAsync(Clock.GetUtcNow());
        var closed = await RoundAsync(opened);
        var sent = await ClosedEventAsync(owner, eventType);
        await Source.RunDueAsync(Clock.GetUtcNow());
        var again = await RoundAsync(opened);

        openChanges.ShouldBe(1);
        opened.GetProperty("clock").GetProperty("limitMs").GetInt32().ShouldBe(LIMIT_SECONDS * 1000);
        opened.GetProperty("clock").GetProperty("closesAt").GetInt64().ShouldBe(closesAt.ToUnixTimeMilliseconds());
        next.ShouldNotBeNull().ShouldBeLessThanOrEqualTo(closesAt.AddMilliseconds(500));
        early.ClosedAt.ShouldBeNull();
        closed.ClosedAt.ShouldBe(Clock.GetUtcNow());
        closed.Revision.ShouldBe(early.Revision + 1);
        closed.ClosesAt.ShouldBe(closesAt);
        sent.TryGetProperty("clock", out _).ShouldBeFalse();
        again.Revision.ShouldBe(closed.Revision, "a closed round is left alone");
    }

    [Test]
    public async Task Run_WhenThePublishFails_ShouldSendItAtTheNextTurn()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await owner.Connection.InvokeAsync("WatchAudience", live.DeckId);
        _publisher.FailOnce(live.DeckId);

        // The host's own service runs both turns: a RunDueAsync called here would race it.
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS + 1));
        await Bounded.AwaitAsync(_sourceLog.WhenLogged(line => line.Contains("Announcing that round")), "The failed announcement");
        var closed = await RoundAsync(opened);
        Clock.Advance(RoundDeadlines.Idle);
        var sent = await ClosedEventAsync(owner, "wordCloud");

        _publisher.Failed.ShouldBeTrue();
        closed.ClosedAt.ShouldNotBeNull();
        sent.GetProperty("round").GetString().ShouldBe(opened.GetProperty("round").GetString());
    }

    [Test]
    public async Task Run_WhenOneDecksPublishHangs_ShouldCloseTheOtherAndSendTheFirstLater()
    {
        var hung = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var hungRound = await OpenAsync(hung);
        await using var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await owner.Connection.InvokeAsync("WatchAudience", hung.DeckId);
        var release = _publisher.Hold(hung.DeckId);
        Clock.Advance(TimeSpan.FromSeconds(1));
        var other = await GoLiveAsync(OPEN_TEXT, LIMIT_SECONDS);
        var otherRound = await OpenAsync(other);
        await using var otherOwner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await otherOwner.Connection.InvokeAsync("WatchAudience", other.DeckId);

        // The host's own service runs the turns. The hung deck's round is due first.
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS - 1) + TimeSpan.FromMilliseconds(600));
        await Bounded.AwaitAsync(_publisher.Held, "The hung deck's publish");
        // Ends that turn's wait, and the other's round is due.
        Clock.Advance(TimeSpan.FromSeconds(1));
        var otherSent = await ClosedEventAsync(otherOwner, "openText");
        var closed = await RoundAsync(otherRound);
        release.SetResult();
        var sent = await ClosedEventAsync(owner, "wordCloud");

        closed.ClosedAt.ShouldNotBeNull();
        otherSent.GetProperty("round").GetString().ShouldBe(otherRound.GetProperty("round").GetString());
        sent.GetProperty("round").GetString().ShouldBe(hungRound.GetProperty("round").GetString());
    }

    [Test]
    public async Task Run_WhenAWordWasHidden_ShouldKeepItHidden()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        await SubmittedAsync(live, guest, opened, "Calm");
        using var hidden = await Client.PostAsync($"{Route(live)}/entries/1/hide", null);
        hidden.EnsureSuccessStatusCode();
        await using var room = await JoinAsync(live);

        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS + 1));
        await Source.RunDueAsync(Clock.GetUtcNow());
        var sent = await ClosedEventAsync(room.NextAudienceAsync, "wordCloud");
        var control = await Client.GetFromJsonAsync<JsonElement>(Route(live));

        control.GetProperty("phase").GetString().ShouldBe("closed");
        control.GetProperty("entries")[0].GetProperty("hidden").GetBoolean().ShouldBeTrue();
        sent.GetProperty("words").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Run_WhenTwoInstancesRunAtOnce_ShouldCloseTheRoundOnce()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        var before = await RoundAsync(opened);
        _locks.Watch(OpenResponseControls.RoundLock(live.DeckId));
        _starts.Reset();
        _roundUpdate.Arm(SecondQueued);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS + 1));

        await Bounded.AwaitAsync(
            Task.WhenAll(Source.RunDueAsync(Clock.GetUtcNow()), Source.RunDueAsync(Clock.GetUtcNow())), "both runs", Gate.DefaultLimit);
        _roundUpdate.Disarm();

        var closed = await RoundAsync(opened);
        closed.ClosedAt.ShouldNotBeNull();
        closed.Revision.ShouldBe(before.Revision + 1);
    }

    [Test]
    public async Task Run_WhenClosingOneRoundFails_ShouldCloseTheOthersAndTryItAgain()
    {
        var broken = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var brokenRound = await OpenAsync(broken);
        var other = await GoLiveAsync(OPEN_TEXT, LIMIT_SECONDS + 1);
        var otherRound = await OpenAsync(other);
        _failing.Arm(Guid.Parse(brokenRound.GetProperty("round").GetString()!));
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS + 2));

        await Source.RunDueAsync(Clock.GetUtcNow());
        var failed = await RoundAsync(brokenRound);
        var closed = await RoundAsync(otherRound);
        _failing.Disarm();
        await Source.RunDueAsync(Clock.GetUtcNow());
        var retried = await RoundAsync(brokenRound);

        failed.ClosedAt.ShouldBeNull();
        closed.ClosedAt.ShouldNotBeNull();
        retried.ClosedAt.ShouldNotBeNull();
    }

    [TestCase(WORD_CLOUD)]
    [TestCase(OPEN_TEXT)]
    public async Task Submit_WhenItArrivedInTime_ShouldCount(string layout)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS));
        // The request arrives at the last moment, and the clock moves past the end before it is stored.
        _slow.Arm(() =>
        {
            Clock.Advance(TimeSpan.FromMilliseconds(300));
            return Task.CompletedTask;
        });

        using var response = await SubmitAsync(live, guest, opened, "Calm");

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        _slow.Fired.ShouldBeTrue();
        (await TextsAsync(opened)).ShouldBe(["Calm"]);
    }

    [TestCase(WORD_CLOUD, "wordCloud", "words")]
    [TestCase(OPEN_TEXT, "openText", "answers")]
    public async Task Submit_WhenItWaitsOnTheLockWhileTheRoundTimesOut_ShouldBeStoredAndPublished(string layout, string eventType, string list)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        await using var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await owner.Connection.InvokeAsync("WatchAudience", live.DeckId);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS));
        Task closing = Task.CompletedTask;
        HoldTheDecksLock(live, () =>
        {
            Clock.Advance(TimeSpan.FromSeconds(1));
            return closing = Source.RunDueAsync(Clock.GetUtcNow());
        });

        using var response = await SubmitAsync(live, guest, opened, "Calm");
        _roundUpdate.Disarm();
        await closing;

        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        body.ShouldContain("Calm");
        var round = await RoundAsync(opened);
        round.ClosedAt.ShouldNotBeNull();
        (await TextsAsync(opened)).ShouldBe(["Calm"]);
        var sent = await ClosedEventAsync(owner, eventType);
        // The close's own event reads the round and then its answers, so it can carry the answer under the revision from
        // before it. The answer's event follows with both.
        while (sent.GetProperty(list).GetArrayLength() == 0 || sent.GetProperty("revision").GetInt32() != round.Revision)
        {
            sent = await ClosedEventAsync(owner, eventType);
        }
        var view = await (await guest.GetPathAsync($"/api/join/{live.Code}/slides/{SLIDE}/response")).Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("phase").GetString().ShouldBe("closed");
        view.ToString().ShouldContain("Calm");
    }

    [TestCase(WORD_CLOUD)]
    [TestCase(OPEN_TEXT)]
    public async Task Submit_WhenItWaitsOnTheLockWhileThePresenterCloses_ShouldBeRefused(string layout)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS - 1));
        Task<HttpResponseMessage>? closing = null;
        HoldTheDecksLock(live, () => closing = Client.PostAsync($"{Route(live)}/close", null));

        using var response = await SubmitAsync(live, guest, opened, "Calm");
        _roundUpdate.Disarm();
        using var closed = await closing!;

        closed.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"wrong_phase"}""");
        (await TextsAsync(opened)).ShouldBeEmpty();
    }

    [TestCase(WORD_CLOUD, "wordCloud")]
    [TestCase(OPEN_TEXT, "openText")]
    public async Task Submit_WhenANewRoundOpenedSinceItsRoundTimedOut_ShouldBeStoredInTheOldOne(string layout, string eventType)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        await using var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await owner.Connection.InvokeAsync("WatchAudience", live.DeckId);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS));
        JsonElement next = default;
        _slow.Arm(async () =>
        {
            Clock.Advance(TimeSpan.FromSeconds(1));
            await Source.RunDueAsync(Clock.GetUtcNow());
            using var response = await Client.PostAsync($"{Route(live)}/new-round", null);
            next = await response.Content.ReadFromJsonAsync<JsonElement>();
        });

        using var stored = await SubmitAsync(live, guest, opened, "Calm");
        using var hidden = await Client.PostAsync($"{Route(live)}/new-round", null);

        stored.StatusCode.ShouldBe(HttpStatusCode.OK, await stored.Content.ReadAsStringAsync());
        (await TextsAsync(opened)).ShouldBe(["Calm"]);
        (await TextsAsync(next)).ShouldBeEmpty();
        // Everything sent between the second round's opening and the third's is about the second.
        var numbers = new List<int>();
        var sent = await owner.NextAudienceAsync();
        while (sent.GetProperty("type").GetString() != eventType || sent.GetProperty("number").GetInt32() < 3)
        {
            if (sent.GetProperty("type").GetString() == eventType)
            {
                numbers.Add(sent.GetProperty("number").GetInt32());
            }
            sent = await owner.NextAudienceAsync();
        }
        numbers.SkipWhile(number => number < 2).ShouldNotBeEmpty();
        numbers.SkipWhile(number => number < 2).ShouldAllBe(number => number == 2);
    }

    [TestCase(WORD_CLOUD)]
    [TestCase(OPEN_TEXT)]
    public async Task Submit_WhenTheSessionEndedSinceItsRoundTimedOut_ShouldBeRefused(string layout)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS));
        _slow.Arm(async () =>
        {
            Clock.Advance(TimeSpan.FromSeconds(1));
            await Source.RunDueAsync(Clock.GetUtcNow());
            using var ended = await Client.DeleteAsync($"/api/decks/{live.DeckId}/live");
            ended.EnsureSuccessStatusCode();
        });

        using var response = await SubmitAsync(live, guest, opened, "Calm");

        _slow.Fired.ShouldBeTrue();
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"wrong_phase"}""");
        (await TextsAsync(opened)).ShouldBeEmpty();
    }

    [Test]
    public async Task Submit_WhenItNamesAnotherSlidesTimedOutRound_ShouldStoreNothing()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        await OpenAsync(live);
        await using (var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam))
        {
            await DeckSeed.AddSlideAsync(agent, live.DeckId, OPEN_TEXT, """{"question":"And why?","limit":10}""");
        }
        using var opening = await Client.PostAsync($"/api/decks/{live.DeckId}/slides/{SLIDE + 1}/response/open", null);
        var other = await opening.Content.ReadFromJsonAsync<JsonElement>();
        await using var guest = await JoinAsync(live);
        Clock.Advance(TimeSpan.FromSeconds(10));
        _slow.Arm(async () =>
        {
            Clock.Advance(TimeSpan.FromSeconds(1));
            await Source.RunDueAsync(Clock.GetUtcNow());
        });

        using var response = await SubmitAsync(live, guest, other, "Calm");

        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"stale"}""");
        (await TextsAsync(other)).ShouldBeEmpty();
    }

    [TestCase(WORD_CLOUD)]
    [TestCase(OPEN_TEXT)]
    public async Task Submit_WhenAnotherAnswerWasStoredFirst_ShouldCountBoth(string layout)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var first = await JoinAsync(live);
        await using var second = await JoinAsync(live);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS) - TimeSpan.FromMilliseconds(100));

        await SubmittedAsync(live, first, opened, "Calm");
        await SubmittedAsync(live, second, opened, "Busy");

        (await TextsAsync(opened)).Order().ShouldBe(["Busy", "Calm"]);
        (await RoundAsync(opened)).Revision.ShouldBe(2);
    }

    [TestCase(WORD_CLOUD)]
    [TestCase(OPEN_TEXT)]
    public async Task Submit_WhenAGuestSendsAgainFromTheSameView_ShouldReplaceTheirOwn(string layout)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);

        await SubmittedAsync(live, guest, opened, "Calm");
        await SubmittedAsync(live, guest, opened, "Busy");

        (await TextsAsync(opened)).ShouldBe(["Busy"]);
    }

    [Test]
    public async Task Submit_WhenAddedTimeIsStillBeingSaved_ShouldCount()
    {
        var live = await GoLiveAsync(OPEN_TEXT, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS));
        _locks.Watch(OpenResponseControls.RoundLock(live.DeckId));
        _starts.Reset();
        _roundUpdate.Arm(SecondQueued);
        // Held after its write and before its commit.
        var adding = Client.PostAsJsonAsync($"{Route(live)}/time", new { seconds = 10 });
        await Bounded.AwaitAsync(_roundUpdate.Engaged, "the added time's write", Gate.DefaultLimit);
        Clock.Advance(TimeSpan.FromMilliseconds(5));

        using var response = await SubmitAsync(live, guest, opened, "Calm");
        _roundUpdate.Disarm();
        using var added = await adding;

        added.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
    }

    [Test]
    public async Task Arrive_WhenTheSlideIsLeftAfterTimeRanOut_ShouldCloseTheRoundOnce()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        var before = await RoundAsync(opened);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS) + TimeSpan.FromMilliseconds(100));

        await ArriveAsync(live, 1);
        Clock.Advance(TimeSpan.FromSeconds(1));
        await Source.RunDueAsync(Clock.GetUtcNow());

        var closed = await RoundAsync(opened);
        closed.ClosedAt.ShouldNotBeNull();
        closed.Revision.ShouldBe(before.Revision + 1);
    }

    [Test]
    public async Task Next_WhenARoundKeepsFailingToClose_ShouldNameALaterDeadline()
    {
        var broken = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var brokenRound = await OpenAsync(broken);
        var later = await GoLiveAsync(OPEN_TEXT, LIMIT_SECONDS * 2);
        await OpenAsync(later);
        var closesAt = Clock.GetUtcNow().AddSeconds(LIMIT_SECONDS * 2);
        _failing.Arm(Guid.Parse(brokenRound.GetProperty("round").GetString()!));
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS + 1));
        await Source.RunDueAsync(Clock.GetUtcNow());

        var next = await Source.NextAsync();

        (await RoundAsync(brokenRound)).ClosedAt.ShouldBeNull();
        next.ShouldBe(closesAt + RoundDeadlines.Grace);
    }

    [Test]
    public async Task Next_WhenARoundCameDueSinceTheLastRun_ShouldStillNameIt()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        var now = Clock.GetUtcNow();
        // A turn that started 5 s ago, and a round that came due after it did. The clock stays, so no other turn starts.
        await Source.RunDueAsync(now.AddSeconds(-5));
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var id = Guid.Parse(opened.GetProperty("round").GetString()!);
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenRounds.Where(r => r.Id == id)
                .ExecuteUpdateAsync(set => set.SetProperty(r => r.ClosesAt, now.AddSeconds(-1)));
        }

        var next = await Source.NextAsync();

        next.ShouldBe(now.AddSeconds(-1) + RoundDeadlines.Grace);
    }

    [Test]
    public async Task AddTime_WhenTheDeckIsNotLive_ShouldSayTheRoundIsNotOpen()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        using var ended = await Client.DeleteAsync($"/api/decks/{live.DeckId}/live");
        ended.EnsureSuccessStatusCode();

        using var response = await Client.PostAsJsonAsync($"{Route(live)}/time", new { seconds = 10 });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"wrong_phase"}""");
    }

    [TestCase(WORD_CLOUD)]
    [TestCase(OPEN_TEXT)]
    public async Task Submit_WhenLate_ShouldBeRefused(string layout)
    {
        var live = await GoLiveAsync(layout, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS) + TimeSpan.FromMilliseconds(1));

        using var beforeClose = await SubmitAsync(live, guest, opened, "Calm");
        var stillOpen = await RoundAsync(opened);
        Clock.Advance(TimeSpan.FromSeconds(1));
        await Source.RunDueAsync(Clock.GetUtcNow());
        using var afterClose = await SubmitAsync(live, guest, opened, "Calm");

        stillOpen.ClosedAt.ShouldBeNull();
        beforeClose.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await beforeClose.Content.ReadAsStringAsync()).ShouldBe("""{"error":"too_late"}""");
        afterClose.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await afterClose.Content.ReadAsStringAsync()).ShouldBe("""{"error":"too_late"}""");
        (await TextsAsync(opened)).ShouldBeEmpty();
    }

    [Test]
    public async Task Submit_WhenThePresenterClosedBeforeTimeRanOut_ShouldNotSayItWasLate()
    {
        var live = await GoLiveAsync(OPEN_TEXT, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        await using var guest = await JoinAsync(live);
        var changes = Deadlines.Changes;
        using var closed = await Client.PostAsync($"{Route(live)}/close", null);
        closed.EnsureSuccessStatusCode();
        var closeChanges = Deadlines.Changes - changes;
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS + 1));

        using var response = await SubmitAsync(live, guest, opened, "Calm");

        closeChanges.ShouldBe(1);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"wrong_phase"}""");
    }

    [Test]
    public async Task AddTime_ShouldMoveTheEnd()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        var closesAt = Clock.GetUtcNow().AddSeconds(LIMIT_SECONDS);
        var before = await RoundAsync(opened);
        var changes = Deadlines.Changes;
        Clock.Advance(TimeSpan.FromSeconds(LIMIT_SECONDS));

        using var response = await Client.PostAsJsonAsync($"{Route(live)}/time", new { seconds = 10 });
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var added = Deadlines.Changes - changes;
        Clock.Advance(TimeSpan.FromSeconds(1));
        await Source.RunDueAsync(Clock.GetUtcNow());
        var moved = await RoundAsync(opened);

        response.StatusCode.ShouldBe(HttpStatusCode.OK, body.ToString());
        body.GetProperty("clock").GetProperty("closesAt").GetInt64().ShouldBe(closesAt.AddSeconds(10).ToUnixTimeMilliseconds());
        body.GetProperty("clock").GetProperty("limitMs").GetInt32().ShouldBe((LIMIT_SECONDS + 10) * 1000);
        added.ShouldBe(1);
        moved.ClosedAt.ShouldBeNull("the old deadline no longer counts");
        moved.Revision.ShouldBe(before.Revision, "a phone's answer in flight is not made stale");
    }

    [TestCase(LIMIT_SECONDS, 5, 0, HttpStatusCode.BadRequest, """{"error":"seconds: must be 10"}""")]
    [TestCase(null, 10, 0, HttpStatusCode.Conflict, """{"error":"wrong_phase"}""")]
    [TestCase(LIMIT_SECONDS, 10, LIMIT_SECONDS + 1, HttpStatusCode.Conflict, """{"error":"wrong_phase"}""")]
    public async Task AddTime_WhenItCantBeAdded_ShouldChangeNothing(int? limit, int seconds, int wait, HttpStatusCode status, string error)
    {
        var live = await GoLiveAsync(WORD_CLOUD, limit);
        var opened = await OpenAsync(live);
        var before = await RoundAsync(opened);
        Clock.Advance(TimeSpan.FromSeconds(wait));

        using var response = await Client.PostAsJsonAsync($"{Route(live)}/time", new { seconds });

        response.StatusCode.ShouldBe(status);
        (await response.Content.ReadAsStringAsync()).ShouldBe(error);
        var after = await RoundAsync(opened);
        after.ClosesAt.ShouldBe(before.ClosesAt);
        after.LimitMs.ShouldBe(before.LimitMs);
    }

    [TestCase(WORD_CLOUD)]
    [TestCase(OPEN_TEXT)]
    public async Task Arrive_WhenThereIsNoLimit_ShouldHaveNoClock(string layout)
    {
        var live = await GoLiveAsync(layout, limit: null);
        var changes = Deadlines.Changes;

        await ArriveAsync(live, SLIDE);
        Deadlines.Changes.ShouldBe(changes, "a round without a limit has no deadline to look up");
        var control = await Client.GetFromJsonAsync<JsonElement>(Route(live));
        var round = await RoundAsync(control);

        control.GetProperty("phase").GetString().ShouldBe("open");
        // The keys it had before there were limits: no clock and no setting.
        control.EnumerateObject().Select(property => property.Name).ShouldBe(
            ["kind", "phase", "round", "number", "revision", "results", "opens", "revealed", "guests", "entries"]);
        round.LimitMs.ShouldBeNull();
        round.ClosesAt.ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenTheSlideHasALimit_ShouldCarryTheSettingInEveryPhase()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);

        var draft = await Client.GetFromJsonAsync<JsonElement>(Route(live));
        await OpenAsync(live);
        using var added = await Client.PostAsJsonAsync($"{Route(live)}/time", new { seconds = 10 });
        var open = await added.Content.ReadFromJsonAsync<JsonElement>();
        using var closing = await Client.PostAsync($"{Route(live)}/close", null);
        var closed = await closing.Content.ReadFromJsonAsync<JsonElement>();

        draft.GetProperty("limit").GetInt32().ShouldBe(LIMIT_SECONDS);
        open.GetProperty("limit").GetInt32().ShouldBe(LIMIT_SECONDS, "the setting, not the round's time");
        closed.GetProperty("limit").GetInt32().ShouldBe(LIMIT_SECONDS);
    }

    [Test]
    public async Task Arrive_WhenThereIsALimit_ShouldStartTheClockForEveryNewRound()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var changes = Deadlines.Changes;

        await ArriveAsync(live, SLIDE);
        var arriveChanges = Deadlines.Changes - changes;
        var first = await RoundAsync(await Client.GetFromJsonAsync<JsonElement>(Route(live)));
        var firstNow = Clock.GetUtcNow();
        changes = Deadlines.Changes;
        await ArriveAsync(live, 1);
        var leaveChanges = Deadlines.Changes - changes;
        Clock.Advance(TimeSpan.FromSeconds(7));
        using var response = await Client.PostAsync($"{Route(live)}/new-round", null);
        var second = await RoundAsync(await response.Content.ReadFromJsonAsync<JsonElement>());

        first.ClosesAt.ShouldBe(firstNow.AddSeconds(LIMIT_SECONDS));
        first.LimitMs.ShouldBe(LIMIT_SECONDS * 1000);
        arriveChanges.ShouldBe(1);
        leaveChanges.ShouldBe(1);
        second.ClosesAt.ShouldBe(Clock.GetUtcNow().AddSeconds(LIMIT_SECONDS));
    }

    [Test]
    public async Task End_WhenTheSessionEnds_ShouldCloseTheRoundAndWakeTheDeadlines()
    {
        var live = await GoLiveAsync(WORD_CLOUD, LIMIT_SECONDS);
        var opened = await OpenAsync(live);
        var changes = Deadlines.Changes;

        using var response = await Client.DeleteAsync($"/api/decks/{live.DeckId}/live");

        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        (await RoundAsync(opened)).ClosedAt.ShouldNotBeNull();
        Deadlines.Changes.ShouldBeGreaterThan(changes);
    }

    // The second racer is queued: on Postgres it has asked for the deck's lock, on SQLite its transaction is waiting.
    private Task SecondQueued => TestDb.IsPostgres ? _locks.SecondAsked : _starts.SecondStarted;

    // At the submit's first read of the roster, starts a close and holds it after its write, so the submit waits for the
    // deck's lock behind it and reads the round as still open until it gets there.
    private void HoldTheDecksLock((string DeckId, string Code, string Layout) live, Func<Task> close)
    {
        _locks.Watch(OpenResponseControls.RoundLock(live.DeckId));
        _slow.Arm(async () =>
        {
            _starts.Reset();
            _roundUpdate.Arm(SecondQueued);
            _ = close();
            await Bounded.AwaitAsync(_roundUpdate.Engaged, "the close's write", Gate.DefaultLimit);
        });
    }

    private static string Route((string DeckId, string Code, string Layout) live) => $"/api/decks/{live.DeckId}/slides/{SLIDE}/response";

    // A deck whose slide 1 is a quote and slide 2 the open-response slide, with the limit slot when given, taken live.
    private async Task<(string DeckId, string Code, string Layout)> GoLiveAsync(string layout, int? limit)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deckId, "Small batches ship sooner");
        // Written as 30.0, which the slot takes as the whole number it is.
        var slots = limit == null ? """{"question":"How do you feel?"}""" : $$"""{"question":"How do you feel?","limit":{{limit}}.0}""";
        await DeckSeed.AddSlideAsync(agent, deckId, layout, slots);
        using var response = await Client.PostAsync($"/api/decks/{deckId}/live", null);
        response.EnsureSuccessStatusCode();
        var code = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
        return (deckId, code, layout);
    }

    private async Task<JsonElement> OpenAsync((string DeckId, string Code, string Layout) live)
    {
        using var response = await Client.PostAsync($"{Route(live)}/open", null);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<GuestClient> JoinAsync((string DeckId, string Code, string Layout) live)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", live.Code);
        return guest;
    }

    private static Task<HttpResponseMessage> SubmitAsync((string DeckId, string Code, string Layout) live, GuestClient guest, JsonElement view, string text)
    {
        var round = view.GetProperty("round").GetString();
        var revision = view.GetProperty("revision").GetInt32();
        var path = $"/api/join/{live.Code}/slides/{SLIDE}";
        return live.Layout == WORD_CLOUD
            ? guest.PutPathAsync($"{path}/words", new { round, revision, words = new[] { text } })
            : guest.PutPathAsync($"{path}/answer", new { round, revision, text });
    }

    private static async Task SubmittedAsync((string DeckId, string Code, string Layout) live, GuestClient guest, JsonElement view, string text)
    {
        using var response = await SubmitAsync(live, guest, view, text);
        response.EnsureSuccessStatusCode();
    }

    private async Task ArriveAsync((string DeckId, string Code, string Layout) live, int slide)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var state = (await scope.ServiceProvider.GetRequiredService<IPresentations>().GetAsync(live.DeckId))! with { Slide = slide };
        await Factory.Services.GetServices<IPresentationObserver>().OfType<OpenResponseArrival>().Single().OnChangedAsync(state);
    }

    // The row of the round a control view names.
    private async Task<OpenRound> RoundAsync(JsonElement view)
    {
        var id = Guid.Parse(view.GetProperty("round").GetString()!);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenRounds.AsNoTracking().SingleAsync(r => r.Id == id);
    }

    private async Task<List<string>> TextsAsync(JsonElement view)
    {
        var id = Guid.Parse(view.GetProperty("round").GetString()!);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenEntries.AsNoTracking()
            .Where(e => e.RoundId == id).Select(e => e.Text).ToListAsync();
    }

    private static Task<JsonElement> ClosedEventAsync(HubReceiver receiver, string type) => ClosedEventAsync(receiver.NextAudienceAsync, type);

    private static async Task<JsonElement> ClosedEventAsync(Func<Task<JsonElement>> next, string type)
    {
        var sent = await next();
        while (sent.GetProperty("type").GetString() != type || sent.GetProperty("phase").GetString() != "closed")
        {
            sent = await next();
        }
        return sent;
    }

    // The real publisher, except that the next publish for an armed deck throws, as when its read of the database fails,
    // or waits, as on a lock someone else holds.
    private sealed class FailingPublisher : IWordCloudPublisher
    {
        private IWordCloudPublisher? _real;
        private string? _deck;

        public bool Failed { get; private set; }

        public IWordCloudPublisher Wrap(IWordCloudPublisher real)
        {
            _real = real;
            return this;
        }

        public void FailOnce(string deckId) => _deck = deckId;

        private readonly TaskCompletionSource _held = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private volatile string? _hungDeck;

        // Completes when a publish is waiting.
        public Task Held => _held.Task;

        // The publishes for the deck wait until the returned source completes.
        public TaskCompletionSource Hold(string deckId)
        {
            _hungDeck = deckId;
            return _release;
        }

        public Task PublishAsync(string deckId, int slide, CancellationToken cancellationToken)
        {
            if (_hungDeck == deckId)
            {
                return AfterReleaseAsync(deckId, slide, cancellationToken);
            }
            if (_deck == deckId)
            {
                _deck = null;
                Failed = true;
                throw new InvalidOperationException("The publish failed.");
            }
            return _real!.PublishAsync(deckId, slide, cancellationToken);
        }

        private async Task AfterReleaseAsync(string deckId, int slide, CancellationToken cancellationToken)
        {
            _held.TrySetResult();
            await _release.Task;
            await _real!.PublishAsync(deckId, slide, cancellationToken);
        }
    }

    // While armed, every write that names this round fails, as a save that the database refuses.
    private sealed class FailingRoundWrite : DbCommandInterceptor
    {
        private volatile string? _round;

        public void Arm(Guid round) => _round = round.ToString();

        public void Disarm() => _round = null;

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Check(command);
            return ValueTask.FromResult(result);
        }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            Check(command);
            return ValueTask.FromResult(result);
        }

        private void Check(DbCommand command)
        {
            if (_round is { } round && command.CommandText.Contains("UPDATE \"OpenRounds\"", StringComparison.Ordinal)
                && command.Parameters.Cast<DbParameter>().Any(p => string.Equals(p.Value?.ToString(), round, StringComparison.OrdinalIgnoreCase)))
            {
                throw new InvalidOperationException("The write was refused.");
            }
        }
    }

    // Runs an action once, at a submit's first read of the roster: after the request arrived and before it is stored.
    private sealed class AdvanceOnSubmit : DbCommandInterceptor
    {
        private Func<Task>? _action;

        public bool Fired { get; private set; }

        public void Arm(Func<Task> action)
        {
            Fired = false;
            _action = action;
        }

        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            if (command.CommandText.Contains("\"AudienceJoins\"", StringComparison.Ordinal) && Interlocked.Exchange(ref _action, null) is { } action)
            {
                Fired = true;
                await action();
            }
            return result;
        }
    }
}
