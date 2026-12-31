using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// What the tests of a quick word cloud or short text share (SW-619 C11): the real start and guest routes, and the rows.
// The quick poll is asked on the deck's quote slide, where LiveDeckAsync puts the presenter.
public abstract class QuickOpenFixture : QuickPollLeavingFixture
{
    // A gate holds one call, once, so each test has its own.
    private Gate _transactionGate = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        var hold = new HeldTransactions(() => _transactionGate);
        services.ConfigureAppDbContext(options => options.AddInterceptors(hold));
    }

    [SetUp]
    public void NewTransactionGate() => _transactionGate = new Gate();

    [TearDown]
    public void LetTheTransactionGo() => _transactionGate.Release();

    // Holds the next transaction before it begins: its request has made its reads and has locked nothing.
    protected Gate HoldTheNextTransaction()
    {
        _transactionGate.Arm(HeldTransactions.NEXT);
        return _transactionGate;
    }

    // The gone events of quick word clouds and short texts sent for the deck from now on.
    protected GoneListener ListenForGone(string deckId) => new(Factory.Services.GetRequiredService<IAudienceEvents>(), deckId);

    protected async Task<Asked> AskAsync(SeededPoll deck, string preset, string? question = null)
    {
        var view = await OpenViewAsync(await StartAsync(deck.DeckId, new { slide = SLIDE, preset, question }));
        return new Asked(deck, preset, Guid.Parse(view.GetProperty("quick").GetProperty("id").GetString()!), view.GetProperty("round").GetString()!);
    }

    // The word cloud or short text of a 200 answer to a quick poll action.
    protected static async Task<JsonElement> OpenViewAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        var view = JsonDocument.Parse(body).RootElement;
        view.TryGetProperty("poll", out _).ShouldBeFalse(body);
        return view.GetProperty("open").Clone();
    }

    protected Task<HttpResponseMessage> QuickAsync(Asked asked, string action) => ActAsync(asked.Deck.DeckId, asked.Id, action);

    protected async Task<string> JoinedGuestAsync(SeededPoll deck)
    {
        var guest = GuestCookie.NewId();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.AudienceJoins.Add(new() { SessionId = deck.SessionId, GuestId = guest, JoinedAt = Clock.GetUtcNow() });
        await db.SaveChangesAsync();
        return guest;
    }

    // Sends a guest's words, or short text, for a round through the phone's route.
    protected Task<HttpResponseMessage> SendAsync(Asked asked, string guest, string round, string text = "Calm", int revision = 0)
    {
        var cloud = asked.Preset == "cloud";
        return AsGuestAsync(
            HttpMethod.Put,
            $"/api/join/{asked.Deck.Code}/slides/{SLIDE}/{(cloud ? "words" : "answer")}",
            guest,
            cloud ? new { round, revision, words = new[] { text } } : new { round, revision, text });
    }

    protected async Task<HttpResponseMessage> AsGuestAsync(HttpMethod method, string url, string guest, object? body = null)
    {
        using var request = new HttpRequestMessage(method, url) { Content = body == null ? null : JsonContent.Create(body) };
        request.Headers.Add("Cookie", $"{GuestCookie.NAME}={guest}");
        return await Client.SendAsync(request);
    }

    protected async Task<JsonElement> ShownAsync(Asked asked)
    {
        var response = await Client.GetAsync($"/api/decks/{asked.Deck.DeckId}/slides/{SLIDE}/response");
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    protected Task<HttpResponseMessage> HideAsync(Asked asked, string round)
        => Client.PostAsJsonAsync($"/api/decks/{asked.Deck.DeckId}/slides/{SLIDE}/response/entries/1/hide", new { round });

    protected async Task<IReadOnlyList<OpenRound>> OpenRoundsAsync(Guid quickId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.OpenRounds.AsNoTracking()
            .Where(r => db.OpenResponses.Any(o => o.Id == r.OpenResponseId && o.QuickPollId == quickId))
            .OrderBy(r => r.Number)
            .ToListAsync();
    }

    protected async Task<IReadOnlyList<OpenEntry>> EntriesAsync(Guid quickId)
    {
        var rounds = (await OpenRoundsAsync(quickId)).Select(r => r.Id).ToList();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.OpenEntries.AsNoTracking().Where(e => rounds.Contains(e.RoundId)).ToListAsync();
    }

    // Closed, dismissed, with this many stored words or texts.
    protected async Task ShouldBeLeftAsync(Asked asked, int entries)
    {
        (await RowAsync(asked.Id)).DismissedAt.ShouldNotBeNull();
        (await OpenRoundsAsync(asked.Id)).ShouldAllBe(r => r.ClosedAt != null);
        (await EntriesAsync(asked.Id)).Count.ShouldBe(entries);
        (await IsKeptAsync(await RowAsync(asked.Id))).ShouldBe(entries > 0);
    }

    protected sealed record Asked(SeededPoll Deck, string Preset, Guid Id, string Round);

    protected sealed class GoneListener : IAsyncDisposable
    {
        private readonly Channel<AudienceEvent> _received = Channel.CreateUnbounded<AudienceEvent>();
        private readonly IAudienceEvents _bus;
        private readonly IDisposable _subscription;
        private readonly string _deckId;

        public GoneListener(IAudienceEvents bus, string deckId)
        {
            (_bus, _deckId) = (bus, deckId);
            _subscription = bus.Subscribe(deckId, e => _received.Writer.WriteAsync(e).AsTask());
        }

        // The quick poll ids of the gone events sent so far: one for the presenter and one for the room each time.
        public async Task<IReadOnlyList<Guid>> IdsAsync()
        {
            var marker = new AudienceEnded(_deckId);
            await _bus.PublishAsync(marker);
            var ids = new List<Guid>();
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            for (var next = await _received.Reader.ReadAsync(timeout.Token); !ReferenceEquals(next, marker); next = await _received.Reader.ReadAsync(timeout.Token))
            {
                var quick = (next as WordCloudTally)?.Quick ?? (next as OpenTextTally)?.Quick;
                if (quick is { Dismissed: true })
                {
                    ids.Add(Guid.Parse(quick.Id));
                }
            }
            return ids;
        }

        public ValueTask DisposeAsync()
        {
            _subscription.Dispose();
            return ValueTask.CompletedTask;
        }
    }

    private sealed class HeldTransactions(Func<Gate> gate) : DbTransactionInterceptor
    {
        public const string NEXT = "next";

        public override async ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(
            DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result, CancellationToken cancellationToken = default)
        {
            await gate().PassAsync(NEXT);
            return result;
        }
    }
}
