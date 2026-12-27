using System.Data.Common;
using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Decks.Families;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Decks;

// Two moves that would together make a chain of parents, and the order a move takes its locks in (C1). The races mean
// most on Postgres, where the advisory locks are all that keeps them apart; SQLite has one writer at a time.
[TestFixture]
[CancelAfter(120000)]
public class MoveDeckRaceTests : ApiTestFixture
{
    private readonly AdvisoryLockWatch _locks = new();
    private readonly SecondTransactionWatch _second = new();
    private readonly LockNames _names = new();
    private Gate _reach = null!;

    protected override Dictionary<string, string?> ExtraConfig
        => new() { [SharingLimits.NEW_PER_HOUR_KEY] = "10000", [SharingLimits.NEW_PER_DAY_KEY] = "10000" };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _second, _names));
        // Scoped, as the app registers it, so it reads through the request's own context and transaction.
        var registered = services.Last(d => d.ServiceType == typeof(IDeckSources));
        services.Remove(registered);
        services.AddScoped<IDeckSources>(provider => new GatedSources(
            (IDeckSources)ActivatorUtilities.CreateInstance(provider, registered.ImplementationType!), () => _reach));
    };

    [SetUp]
    public void NewGate() => _reach = new Gate();

    [TearDown]
    public void ReleaseGate() => _reach.Release();

    // Sam's A goes into Alex's B while Alex puts B into Mira's C. The held move has made every check and written nothing.
    [TestCase(true)]
    [TestCase(false)]
    public async Task Move_WhenAGoesIntoBWhileBGoesIntoC_ShouldRefuseOneAndLeaveNoChain(bool aFirst)
    {
        using var sam = ClientFor(TestUser.Sam);
        using var alex = ClientFor(TestUser.Alex);
        using var mira = ClientFor(TestUser.Mira);
        var a = await DeckAsync(TestUser.Sam, "A");
        var b = await DeckAsync(TestUser.Alex, "B");
        var c = await DeckAsync(TestUser.Mira, "C");
        await MoveDeckTests.ShareAsync(alex, b, "named", (TestUser.Sam, "write"));
        await MoveDeckTests.ShareAsync(mira, c, "named", (TestUser.Alex, "write"));
        Task<HttpResponseMessage> AIntoB() => MoveDeckTests.MoveAsync(sam, a, b, null, null);
        Task<HttpResponseMessage> BIntoC() => MoveDeckTests.MoveAsync(alex, b, c, null, null);

        _locks.Watch($"deck:{b}");
        _second.Reset();
        _reach.Arm(aFirst ? a : b);
        var first = aFirst ? AIntoB() : BIntoC();
        await _reach.EnteredAsync();
        var second = aFirst ? BIntoC() : AIntoB();
        await Bounded.AwaitAsync(Task.WhenAny(second, TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted), "the second move to queue or finish");
        _reach.Release();
        await Bounded.AwaitAsync(Task.WhenAll(first, second), "both moves");
        using var held = await first;
        using var queued = await second;

        held.StatusCode.ShouldBe(HttpStatusCode.OK, await held.Content.ReadAsStringAsync());
        await MoveDeckTests.RefusedAsync(queued, HttpStatusCode.Conflict,
            aFirst ? DeckFamilies.HOLDS_DECKS : DeckFamilies.CantPutInside("B"));
        (await ParentsAsync(a, b)).ShouldBe(aFirst ? [b, null] : [null, c]);
    }

    [Test]
    public async Task Move_ShouldLockTheDeckAndBothParentsInOrdinalOrderThenTheFolders()
    {
        if (!TestDb.IsPostgres)
        {
            Assert.Ignore("Only Postgres takes named locks.");
        }
        using var sam = ClientFor(TestUser.Sam);
        var first = await DeckAsync(TestUser.Sam, "First");
        var second = await DeckAsync(TestUser.Sam, "Second");
        var deck = await DeckAsync(TestUser.Sam, "Deck");
        using var into = await MoveDeckTests.MoveAsync(sam, deck, first, null, null);
        into.StatusCode.ShouldBe(HttpStatusCode.OK);
        _names.Clear();

        using var across = await MoveDeckTests.MoveAsync(sam, deck, second, null, first);

        across.StatusCode.ShouldBe(HttpStatusCode.OK, await across.Content.ReadAsStringAsync());
        var taken = _names.Taken;
        taken.Count.ShouldBe(4);
        taken.Take(3).ShouldBe(new[] { deck, first, second }.Order(StringComparer.Ordinal).Select(id => $"deck:{id}"));
        taken[3].ShouldStartWith("folders:");
    }

    private async Task<string> DeckAsync(TestUser owner, string title)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, owner);
        return await DeckSeed.CreateDeckAsync(agent, title);
    }

    private async Task<string?[]> ParentsAsync(params string[] decks)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var parents = await db.Decks.Where(d => decks.Contains(d.Id)).ToDictionaryAsync(d => d.Id, d => d.ParentId);
        return decks.Select(d => parents[d]).ToArray();
    }

    // Holds a move where it reads who the deck is open to before its write: after its locks and every check about the decks.
    private sealed class GatedSources(IDeckSources inner, Func<Gate> gate) : IDeckSources
    {
        public IQueryable<Deck> Of(string deckId) => inner.Of(deckId);

        public async Task<IReadOnlyDictionary<string, DeckReach>> ReachAsync(IReadOnlyCollection<string> deckIds)
        {
            foreach (var id in deckIds)
            {
                await gate().PassAsync(id);
            }
            return await inner.ReachAsync(deckIds);
        }

        public Task<IReadOnlyDictionary<string, NamedGrant>> NamedToAsync(string email) => inner.NamedToAsync(email);

        public Task<bool> IsNamedToAsync(string deckId, string email) => inner.IsNamedToAsync(deckId, email);

        public Task<DeckReach?> ThroughParentAsync(string deckId) => inner.ThroughParentAsync(deckId);
    }

    private sealed class LockNames : DbCommandInterceptor
    {
        private readonly Lock _lock = new();
        private readonly List<string> _taken = [];

        public IReadOnlyList<string> Taken
        {
            get
            {
                lock (_lock)
                {
                    return [.. _taken];
                }
            }
        }

        public void Clear()
        {
            lock (_lock)
            {
                _taken.Clear();
            }
        }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (command.CommandText.Contains("pg_advisory_xact_lock", StringComparison.Ordinal))
            {
                lock (_lock)
                {
                    _taken.Add((string)command.Parameters[0].Value!);
                }
            }
            return ValueTask.FromResult(result);
        }
    }
}
