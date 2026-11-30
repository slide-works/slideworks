using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.OpenResponses;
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
    private readonly SecondWriterGate _gate = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_gate));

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
