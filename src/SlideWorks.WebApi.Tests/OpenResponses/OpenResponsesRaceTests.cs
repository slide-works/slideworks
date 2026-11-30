using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.OpenResponses;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.Slides;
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
    private const int SLIDE = 1;
    private const int WORD_CLOUD_SLIDE = 2;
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
        var round = await SeedRoundAsync(live, "Focused", "Calm");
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
        (await RevisionAsync(round)).ShouldBe(3, "each hide took the revision the other left");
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

    // A deck whose slide 1 is a quote and slide 2 a word cloud, taken live by its owner.
    private async Task<(string DeckId, Guid SlideId, Guid SessionId)> GoLiveWithAWordCloudAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deckId, "Small batches ship sooner");
        await DeckSeed.AddSlideAsync(agent, deckId, "word-cloud", """{"question":"How do you feel?"}""");
        using var response = await Client.PostAsync($"/api/decks/{deckId}/live", null);
        response.EnsureSuccessStatusCode();
        var sessionId = Guid.Parse((await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sessionId").GetString()!);
        await using var scope = Factory.Services.CreateAsyncScope();
        var slideId = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == WORD_CLOUD_SLIDE - 1)
            .Select(s => s.Id)
            .SingleAsync();
        return (deckId, slideId, sessionId);
    }

    // Round 1 of the slide, open at revision 1, with one row per word from its own guest.
    private async Task<Guid> SeedRoundAsync((string DeckId, Guid SlideId, Guid SessionId) live, params string[] words)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var response = new OpenResponse { Id = Guid.NewGuid(), DeckId = live.DeckId, SlideId = live.SlideId, Kind = OpenResponseKind.WordCloud };
        var round = new OpenRound { Id = Guid.NewGuid(), OpenResponseId = response.Id, SessionId = live.SessionId, Number = 1, Revision = 1, OpenedAt = Clock.GetUtcNow().AddMinutes(-5) };
        db.OpenResponses.Add(response);
        db.OpenRounds.Add(round);
        db.OpenEntries.AddRange(words.Select((word, index) => new OpenEntry
        {
            Id = Guid.NewGuid(),
            RoundId = round.Id,
            GuestId = $"guest-{index}",
            Position = 0,
            Text = OpenTextRules.Collapse(word),
            TextKey = OpenTextRules.KeyOf(word),
        }));
        await db.SaveChangesAsync();
        return round.Id;
    }

    [Test]
    public async Task Submit_WhenTwoGuestsSubmitAtTheSameRevision_ShouldAcceptOneAndRefuseOneAsStale()
    {
        var (first, second) = (GuestCookie.NewId(), GuestCookie.NewId());
        var seeded = await SeedAsync(first, second);
        using var http = ClientFor(TestUser.Anonymous);
        if (TestDb.IsPostgres)
        {
            _gate.Arm();
        }

        var one = http.SendAsync(Words(seeded.Code, first, seeded.RoundId, "alpha"));
        var two = http.SendAsync(Words(seeded.Code, second, seeded.RoundId, "beta"));
        await Bounded.AwaitAsync(Task.WhenAll(one, two), "both submits", Gate.DefaultLimit);
        using var a = await one;
        using var b = await two;

        new[] { a.StatusCode, b.StatusCode }.Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.Conflict]);
        var refused = a.StatusCode == HttpStatusCode.Conflict ? a : b;
        (await refused.Content.ReadAsStringAsync()).ShouldContain("stale");
        (await RevisionAsync(seeded.RoundId)).ShouldBe(2, "exactly one submit bumped the revision");
    }

    private static HttpRequestMessage Words(string code, string guestId, Guid roundId, string word)
    {
        var request = new HttpRequestMessage(HttpMethod.Put, $"/api/join/{code}/slides/{SLIDE}/words")
        {
            Content = JsonContent.Create(new { round = roundId.ToString(), revision = 1, words = new[] { word } }),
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

    private async Task<(string Code, Guid RoundId)> SeedAsync(params string[] guests)
    {
        using var created = await Client.PostAsJsonAsync("/api/decks", new { title = "Word cloud" });
        created.EnsureSuccessStatusCode();
        var deckId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var code = await db.Decks.Where(d => d.Id == deckId).Select(d => d.JoinCode).SingleAsync();
        var now = Clock.GetUtcNow();
        var sessionId = Guid.NewGuid();
        db.AudienceSessions.Add(new AudienceSession { Id = sessionId, DeckId = deckId, StartedAt = now.AddHours(-4) });
        foreach (var guest in guests)
        {
            db.AudienceJoins.Add(new AudienceJoin { SessionId = sessionId, GuestId = guest, JoinedAt = now });
        }
        var slideId = Guid.NewGuid();
        db.Slides.Add(new Slide
        {
            Id = slideId,
            DeckId = deckId,
            Position = SLIDE - 1,
            Layout = "word-cloud",
            SlotsJson = JsonSerializer.Serialize(new Dictionary<string, string> { ["question"] = "One word?" }),
            Steps = 0,
            Revision = 1,
        });
        var responseId = Guid.NewGuid();
        db.OpenResponses.Add(new OpenResponse { Id = responseId, DeckId = deckId, SlideId = slideId, Kind = OpenResponseKind.WordCloud });
        var roundId = Guid.NewGuid();
        db.OpenRounds.Add(new OpenRound { Id = roundId, OpenResponseId = responseId, SessionId = sessionId, Number = 1, Revision = 1, OpenedAt = now.AddHours(-4), RevealedAt = now.AddHours(-4) });
        await db.SaveChangesAsync();
        return (code, roundId);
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
