using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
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

    private readonly AdvisoryLockWatch _locks = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .ConfigureAppDbContext(options => options.AddInterceptors(_locks))
        .AddScoped<ShareGuard>()
        .AddScoped<IShareGuard>(provider => new GatedShareGuard(provider.GetRequiredService<ShareGuard>(), _gate, NoteAdmitted));

    private int _admitted;

    // Completes when a second share gets through the guard while the first is held: on Postgres that is the lock missing.
    private TaskCompletionSource _passed = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private void NoteAdmitted()
    {
        if (Interlocked.Increment(ref _admitted) > 1)
        {
            _passed.TrySetResult();
        }
    }

    [SetUp]
    public void NewGate()
    {
        _gate = new Gate();
        _passed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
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
        // The setup shares above were admitted too; the count starts at the race.
        Volatile.Write(ref _admitted, 0);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            _locks.Watch($"share-limit:{(await TestPeople.SignInAsync(scope.ServiceProvider, user)).Id}");
        }
        _gate.Arm(GatedShareGuard.Key);

        var a = ShareLimitApi.ShareAsync(first, deckA, [.. nine, ShareLimitApi.NewEmails(1)[0]]);
        // Bounded by Gate.DefaultLimit (10 seconds): if the first share never reaches the guard, the test fails with a
        // TimeoutException instead of hanging. Nothing else here waits on the clock; B is held by the transaction, not a sleep.
        await _gate.EnteredAsync();
        var b = ShareLimitApi.ShareAsync(second, deckB, ShareLimitApi.NewEmails(1));
        if (TestDb.IsPostgres)
        {
            // B either gets through the guard with A's rows unseen (nothing made it wait) or asks for this sharer's lock, which A
            // holds, and queues behind it. A is let go only after one of the two, so a missing lock cannot hide behind B
            // starting late; no other lock or waiter counts. On SQLite B cannot begin its write transaction until A commits.
            var queued = _locks.SecondAsked;
            await Bounded.AwaitAsync(Task.WhenAny(_passed.Task, queued), "B neither passed the guard nor asked for the sharer's lock", Gate.DefaultLimit);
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
