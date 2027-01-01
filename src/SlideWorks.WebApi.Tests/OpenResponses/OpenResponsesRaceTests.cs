using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.OpenResponses;

// Two writers on one open-response round (two pods, two requests). On Postgres the first writer is held at its first write
// until the second has either asked for the deck's open-round lock (it is waiting) or reached a write of its own (no lock
// held it back), so the race window is open on purpose. On SQLite BEGIN IMMEDIATE serialises the writers and starts no
// observable transaction, so nothing is held and the same outcome is asserted.
[TestFixture]
[CancelAfter(60000)]
public class OpenResponsesRaceTests : ApiTestFixture
{
    private const int WORD_CLOUD_SLIDE = 2;
    private const int ROOM = 40;
    private readonly SecondWriterGate _gate = new();
    private readonly AdvisoryLockWatch _locks = new();
    private readonly SecondTransactionWatch _starts = new();
    private readonly WriteHold _roundUpdate = new(WriteHold.Writes("UPDATE", "OpenRounds"));
    private readonly WriteHold _roundInsert = new(
        WriteHold.Writes("INSERT", "OpenRounds"),
        sql => WriteHold.Writes("INSERT", "OpenResponses")(sql) || WriteHold.Reads("OpenRounds")(sql));

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_gate, _locks, _starts, _roundUpdate, _roundInsert));

    // The second racer is queued: on Postgres it has asked for the deck's open-round lock, on SQLite its transaction is
    // waiting for the write lock the first one holds.
    private Task SecondQueued => TestDb.IsPostgres ? _locks.SecondAsked : _starts.SecondStarted;

    private void Watch(string deckId)
    {
        _locks.Watch(OpenResponseControls.RoundLock(deckId));
        _starts.Reset();
    }

    [Test]
    public async Task Moderate_WhenTwoModeratorsActAtOnce_ShouldGiveSequentialRevisions()
    {
        var live = await GoLiveWithAWordCloudAsync();
        var (round, _) = await OpenRoundWithWordsAsync(live, "Focused", "Calm");
        var before = await RevisionAsync(round);
        Watch(live.DeckId);
        _roundUpdate.Arm(SecondQueued);

        // Entry 1 is "Calm", entry 2 "Focused" (count, then text). Each hide reads the revision, adds one and writes it.
        var one = Client.PostAsync($"/api/decks/{live.DeckId}/slides/{WORD_CLOUD_SLIDE}/response/entries/1/hide", null);
        var two = Client.PostAsync($"/api/decks/{live.DeckId}/slides/{WORD_CLOUD_SLIDE}/response/entries/2/hide", null);
        await Bounded.AwaitAsync(Task.WhenAll(one, two), "both hides", Gate.DefaultLimit);
        _roundUpdate.Disarm();
        using var a = await one;
        using var b = await two;

        a.StatusCode.ShouldBe(HttpStatusCode.OK);
        b.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RevisionAsync(round)).ShouldBe(before + 2, "each hide took the revision the other left");
        await using var scope = Factory.Services.CreateAsyncScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenEntries.AsNoTracking().Where(e => e.RoundId == round).ToListAsync())
            .ShouldAllBe(entry => entry.HiddenAt != null);
    }

    [Test]
    public async Task Open_WhenTwoPodsOpenTheFirstRoundOfASlideAtOnce_ShouldOpenOne()
    {
        var live = await GoLiveWithAWordCloudAsync();
        Watch(live.DeckId);
        _roundInsert.Arm(SecondQueued);

        // The slide has no round row yet, so there is nothing to lock a row on: only the deck's lock orders the two opens.
        var one = Client.PostAsync($"/api/decks/{live.DeckId}/slides/{WORD_CLOUD_SLIDE}/response/open", null);
        var two = Client.PostAsync($"/api/decks/{live.DeckId}/slides/{WORD_CLOUD_SLIDE}/response/open", null);
        await Bounded.AwaitAsync(Task.WhenAll(one, two), "both opens", Gate.DefaultLimit);
        _roundInsert.Disarm();
        using var a = await one;
        using var b = await two;

        // Opening a round that is open is not an error (it comes back unchanged), so both answer 200; what must hold is one
        // response row and one round row, not two rounds or a unique-index failure on the second insert.
        a.StatusCode.ShouldBe(HttpStatusCode.OK);
        b.StatusCode.ShouldBe(HttpStatusCode.OK);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.OpenResponses.CountAsync(r => r.DeckId == live.DeckId)).ShouldBe(1);
        (await db.OpenRounds.CountAsync(r => r.SessionId == live.SessionId)).ShouldBe(1);
    }

    [Test]
    public async Task Arrive_WhenTheSessionEndsBeforeTheArrivalCommits_ShouldCloseTheRoundItOpened()
    {
        var live = await GoLiveWithAWordCloudAsync();
        Watch(live.DeckId);
        _roundInsert.Arm(SecondQueued);

        // The arrival is held inside its transaction after inserting the slide's first round; only then does the session end.
        await using var arriveScope = Factory.Services.CreateAsyncScope();
        var arrive = arriveScope.ServiceProvider.GetRequiredService<OpenResponseControls>().ArriveAsync(live.DeckId, WORD_CLOUD_SLIDE, CancellationToken.None);
        await Bounded.AwaitAsync(_roundInsert.Engaged, "the arrival's first write", Gate.DefaultLimit);
        await using var endScope = Factory.Services.CreateAsyncScope();
        var end = endScope.ServiceProvider.GetRequiredService<OpenResponseControls>().EndSessionAsync(live.DeckId, live.SessionId, CancellationToken.None);
        await Bounded.AwaitAsync(Task.WhenAll(arrive, end), "arrival and session end", Gate.DefaultLimit);
        _roundInsert.Disarm();

        await using var scope = Factory.Services.CreateAsyncScope();
        var round = await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenRounds.AsNoTracking().SingleAsync(r => r.SessionId == live.SessionId);
        round.ClosedAt.ShouldNotBeNull("a round left open after the session ended");
    }

    // A deck whose slide 1 is a quote and slide 2 a word cloud (or the open-text layout asked for), taken live by its owner.
    private async Task<(string DeckId, Guid SlideId, Guid SessionId, string Code)> GoLiveWithAWordCloudAsync(string layout = "word-cloud")
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deckId, "Small batches ship sooner");
        await DeckSeed.AddSlideAsync(agent, deckId, layout, """{"question":"How do you feel?"}""");
        using var response = await Client.PostAsync($"/api/decks/{deckId}/live", null);
        response.EnsureSuccessStatusCode();
        var sessionId = Guid.Parse((await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sessionId").GetString()!);
        await using var scope = Factory.Services.CreateAsyncScope();
        var slideId = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == WORD_CLOUD_SLIDE - 1)
            .Select(s => s.Id)
            .SingleAsync();
        var code = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.JoinCode).SingleAsync();
        return (deckId, slideId, sessionId, code);
    }

    // The word-cloud slide's round opened through the open route, and one guest per word joined through the hub and
    // submitting that word through the words route. Returns the round and its revision once every word is in.
    private async Task<(Guid Round, int Revision)> OpenRoundWithWordsAsync((string DeckId, Guid SlideId, Guid SessionId, string Code) live, params string[] words)
    {
        var (round, revision) = await OpenRoundAsync(live.DeckId);
        using var http = ClientFor(TestUser.Anonymous);
        foreach (var word in words)
        {
            await using var guest = await JoinAsync(live.Code, GuestCookie.NewId());
            using var response = await http.SendAsync(Words(live.Code, guest.GuestId, round, revision, word));
            response.EnsureSuccessStatusCode();
            revision++;
        }
        return (round, revision);
    }

    private async Task<(Guid Round, int Revision)> OpenRoundAsync(string deckId)
    {
        using var opened = await Client.PostAsync($"/api/decks/{deckId}/slides/{WORD_CLOUD_SLIDE}/response/open", null);
        opened.EnsureSuccessStatusCode();
        var view = await opened.Content.ReadFromJsonAsync<JsonElement>();
        return (Guid.Parse(view.GetProperty("round").GetString()!), view.GetProperty("revision").GetInt32());
    }

    private async Task<GuestClient> JoinAsync(string code, string guestId)
    {
        var guest = await GuestClient.ConnectAsync(Factory, guestId: guestId);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        return guest;
    }

    [Test]
    public async Task Submit_WhenTwoGuestsSubmitAtTheSameRevision_ShouldStoreBoth()
    {
        var live = await GoLiveWithAWordCloudAsync();
        var (round, revision) = await OpenRoundAsync(live.DeckId);
        await using var one = await JoinAsync(live.Code, GuestCookie.NewId());
        await using var two = await JoinAsync(live.Code, GuestCookie.NewId());
        using var http = ClientFor(TestUser.Anonymous);
        if (TestDb.IsPostgres)
        {
            _gate.Arm();
        }

        var first = http.SendAsync(Words(live.Code, one.GuestId, round, revision, "alpha"));
        var second = http.SendAsync(Words(live.Code, two.GuestId, round, revision, "beta"));
        await Bounded.AwaitAsync(Task.WhenAll(first, second), "both submits", Gate.DefaultLimit);
        using var a = await first;
        using var b = await second;

        a.StatusCode.ShouldBe(HttpStatusCode.OK, await a.Content.ReadAsStringAsync());
        b.StatusCode.ShouldBe(HttpStatusCode.OK, await b.Content.ReadAsStringAsync());
        (await RevisionAsync(round)).ShouldBe(revision + 2, "each submit took the revision the other left");
        (await EntriesAsync(round)).Select(e => e.GuestId).Order().ShouldBe(new[] { one.GuestId, two.GuestId }.Order());
    }

    [TestCase("word-cloud")]
    [TestCase("open-text")]
    [Category("bite")]
    public async Task Submit_WhenFortyGuestsSendAtTheSameRevisionToASlideWithoutALimit_ShouldStoreAndCountEveryOne(string layout)
    {
        var live = await GoLiveWithAWordCloudAsync(layout);
        var (round, revision) = await OpenRoundAsync(live.DeckId);
        var guests = await SeatAsync(live.SessionId, ROOM);
        using var http = ClientFor(TestUser.Anonymous);

        var responses = await Task.WhenAll(guests.Select(guest => http.SendAsync(Send(layout, live.Code, guest, round, revision, "Calm"))));

        responses.Select(r => r.StatusCode).ShouldAllBe(status => status == HttpStatusCode.OK);
        (await EntriesAsync(round)).Select(e => e.GuestId).Order().ShouldBe(guests.Order());
        var shown = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{live.DeckId}/slides/{WORD_CLOUD_SLIDE}/response");
        shown.GetProperty("guests").GetInt32().ShouldBe(ROOM);
        (await RevisionAsync(round)).ShouldBe(revision + ROOM);
    }

    [TestCase("word-cloud")]
    [TestCase("open-text")]
    public async Task Submit_WhenAGuestChangesTheAnswerWhileOthersSend_ShouldKeepOnlyTheLast(string layout)
    {
        var live = await GoLiveWithAWordCloudAsync(layout);
        var (round, revision) = await OpenRoundAsync(live.DeckId);
        var guests = await SeatAsync(live.SessionId, 11);
        var (changer, others) = (guests[0], guests.Skip(1).ToList());
        using var http = ClientFor(TestUser.Anonymous);
        (await http.SendAsync(Send(layout, live.Code, changer, round, revision, "First"))).EnsureSuccessStatusCode();

        var responses = await Task.WhenAll(others.Select(guest => http.SendAsync(Send(layout, live.Code, guest, round, revision, "Calm")))
            .Append(http.SendAsync(Send(layout, live.Code, changer, round, revision, "Last"))));

        responses.Select(r => r.StatusCode).ShouldAllBe(status => status == HttpStatusCode.OK);
        var entries = await EntriesAsync(round);
        entries.Count.ShouldBe(guests.Count);
        entries.Single(e => e.GuestId == changer).Text.ShouldBe("Last");
    }

    private async Task<IReadOnlyList<string>> SeatAsync(Guid sessionId, int count)
    {
        var guests = Enumerable.Range(0, count).Select(_ => GuestCookie.NewId()).ToList();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.AudienceJoins.AddRange(guests.Select(guest => new AudienceJoin { SessionId = sessionId, GuestId = guest, JoinedAt = Clock.GetUtcNow() }));
        await db.SaveChangesAsync();
        return guests;
    }

    private async Task<IReadOnlyList<OpenEntry>> EntriesAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenEntries.AsNoTracking()
            .Where(entry => entry.RoundId == roundId)
            .ToListAsync();
    }

    private static HttpRequestMessage Send(string layout, string code, string guestId, Guid roundId, int revision, string text)
    {
        if (layout == "word-cloud")
        {
            return Words(code, guestId, roundId, revision, text);
        }
        var request = new HttpRequestMessage(HttpMethod.Put, $"/api/join/{code}/slides/{WORD_CLOUD_SLIDE}/answer")
        {
            Content = JsonContent.Create(new { round = roundId.ToString(), revision, text }),
        };
        request.Headers.Add("Cookie", $"{GuestCookie.NAME}={guestId}");
        return request;
    }

    private static HttpRequestMessage Words(string code, string guestId, Guid roundId, int revision, string word)
    {
        var request = new HttpRequestMessage(HttpMethod.Put, $"/api/join/{code}/slides/{WORD_CLOUD_SLIDE}/words")
        {
            Content = JsonContent.Create(new { round = roundId.ToString(), revision, words = new[] { word } }),
        };
        request.Headers.Add("Cookie", $"{GuestCookie.NAME}={guestId}");
        return request;
    }

    private async Task<int> RevisionAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenRounds.AsNoTracking()
            .Where(round => round.Id == roundId).Select(round => round.Revision).SingleAsync();
    }

    // Holds the first write after Arm until a second writer shows up: it asks for the open-round lock (and so waits) or
    // writes itself. A second writer that never shows up fails the first, after Gate.DefaultLimit, instead of hanging.
    private sealed class SecondWriterGate : DbCommandInterceptor
    {
        private readonly TaskCompletionSource _secondSeen = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _armed;
        private int _held;
        private int _locks;

        public void Arm() => Volatile.Write(ref _armed, 1);

        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            await ObserveAsync(command.CommandText);
            return result;
        }

        public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            await ObserveAsync(command.CommandText);
            return result;
        }

        private async Task ObserveAsync(string sql)
        {
            if (Volatile.Read(ref _armed) == 0)
            {
                return;
            }
            var lockCall = sql.Contains("pg_advisory_xact_lock", StringComparison.Ordinal);
            var write = sql.StartsWith("UPDATE", StringComparison.Ordinal) || sql.StartsWith("INSERT", StringComparison.Ordinal) || sql.StartsWith("DELETE", StringComparison.Ordinal);
            if (lockCall && Interlocked.Increment(ref _locks) >= 2)
            {
                _secondSeen.TrySetResult();
            }
            else if (write && Interlocked.CompareExchange(ref _held, 1, 0) == 0)
            {
                await Bounded.AwaitAsync(_secondSeen.Task, "the second writer", Gate.DefaultLimit);
            }
            else if (write)
            {
                _secondSeen.TrySetResult();
            }
        }
    }
}
