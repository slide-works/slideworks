using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Sharing;

// Two shares at the edge of the limit, with the first held after the guard has counted (inside its write transaction): the second
// must wait on the sharer's lock (Postgres) or the write transaction (SQLite), then see the first's rows, so exactly one gets
// through. Held after the count, not before it, so without the lock both would count the same stale rows and both pass.
[TestFixture]
public class ShareLimitRaceTests : ApiTestFixture
{
    private Gate _gate = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddScoped<ShareGuard>()
        .AddScoped<IShareGuard>(provider => new GatedShareGuard(provider.GetRequiredService<ShareGuard>(), _gate, () => Interlocked.Increment(ref _admitted)));

    private int _admitted;

    private async Task<long> AdvisoryLockWaitersAsync()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Database.SqlQuery<long>($"SELECT count(*) AS \"Value\" FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())").SingleAsync();
    }

    [SetUp]
    public void NewGate()
    {
        _gate = new Gate();
        _admitted = 0;
    }

    [TearDown]
    public void ReleaseGate() => _gate.Release();

    [Test]
    public async Task Put_WhenTwoSharesRace_ShouldNotPassTheLimit()
    {
        var user = TestUser.NewApproved();
        using var first = ClientFor(user);
        using var second = ClientFor(user);
        var deckA = await SharingApi.CreateDeckAsync(first);
        var deckB = await SharingApi.CreateDeckAsync(first);
        var nine = ShareLimitApi.NewEmails(9);
        (await ShareLimitApi.ShareAsync(first, deckA, nine)).StatusCode.ShouldBe(HttpStatusCode.OK);
        Volatile.Write(ref _admitted, 0);
        _gate.Arm(GatedShareGuard.Key);

        var a = ShareLimitApi.ShareAsync(first, deckA, [.. nine, ShareLimitApi.NewEmails(1)[0]]);
        // Bounded by Gate.DefaultLimit (10 seconds): if the first share never reaches the guard, the test fails with a
        // TimeoutException instead of hanging. Nothing else here waits on the clock; B is held by the transaction, not a sleep.
        await _gate.EnteredAsync();
        var b = ShareLimitApi.ShareAsync(second, deckB, ShareLimitApi.NewEmails(1));
        if (TestDb.IsPostgres)
        {
            // B either gets through the guard on stale rows (nothing made it wait) or sits on the sharer's advisory lock until
            // A commits. A is let go only after one of the two, so a missing lock cannot hide behind B starting late. On SQLite
            // B cannot begin its write transaction until A commits, so there is nothing to wait for.
            await Eventually.HoldsAsync(async () => Volatile.Read(ref _admitted) > 1 || await AdvisoryLockWaitersAsync() > 0, "B neither passed the guard nor queued on the sharer's lock");
        }
        _gate.Release();
        var statuses = new[] { (await a).StatusCode, (await b).StatusCode };

        statuses.Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.TooManyRequests]);
        var stored = (await ShareLimitApi.ViewersAsync(first, deckA)).Length + (await ShareLimitApi.ViewersAsync(first, deckB)).Length;
        stored.ShouldBe(10);
    }
}

// The real guard with a Gate behind it, so a test can hold one share inside its transaction once it has been admitted.
public sealed class GatedShareGuard(ShareGuard inner, Gate gate, Action admitted) : IShareGuard
{
    public const string Key = "guard";

    public async Task AdmitAsync(Guid sharerId, IReadOnlyList<string> newlyAdded)
    {
        await inner.AdmitAsync(sharerId, newlyAdded);
        admitted();
        await gate.PassAsync(Key);
    }
}
