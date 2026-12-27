using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.ScaleOut;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;
using static SlideWorks.WebApi.Tests.Decks.DeleteFamilyTests;

namespace SlideWorks.WebApi.Tests.Decks;

// What changes between a delete's or a restore's first read and its locks (SW-1922 C6). It is held just before its first
// presenting lock, which is after that read; the other write goes in; then it is let go.
[TestFixture]
[CancelAfter(60000)]
public class DeleteFamilyRaceTests : ApiTestFixture
{
    private Gate _beforeLock = null!;
    private Gate _afterLock = null!;

    private readonly ConcurrentQueue<string> _asked = new();

    protected override Action<IServiceCollection>? ConfigureTestServices
        => services => services.Decorate<ILiveLocks>((_, inner) => new BeforeLocks(new CurrentAfterLocks(inner, () => _afterLock), () => _beforeLock, _asked));

    [SetUp]
    public void NewGates()
    {
        _beforeLock = new Gate();
        _afterLock = new Gate();
        _asked.Clear();
    }

    [TearDown]
    public void ReleaseGates()
    {
        _beforeLock.Release();
        _afterLock.Release();
    }

    [Test]
    public async Task Delete_WhenADeckIsPutInsideAfterTheFirstRead_ShouldRefuseAndDeleteNothing()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var first = await InsideAsync(Factory, owner, parent, "Part one");
        var late = await SharingApi.CreateDeckAsync(owner, "Late arrival");

        using var response = await HeldDeleteAsync(owner, parent, () => FamilySeed.PutInsideAsync(Factory, late, parent), first);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict, await response.Content.ReadAsStringAsync());
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString()
            .ShouldBe("This deck holds 2 decks, and they go to Trash with it. Look at the list and confirm again.");
        (await RowsAsync(Factory, parent, first, late)).Values.ShouldAllBe(d => d.DeletedAt == null && d.DeletedWithId == null);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Delete_WhenSomeoneElsesDeckComesOrGoesAfterTheFirstRead_ShouldStillDelete(bool comes)
    {
        using var owner = ClientFor(TestUser.NewApproved());
        using var other = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var mine = await InsideAsync(Factory, owner, parent, "Part one");
        var theirs = await SharingApi.CreateDeckAsync(other, "Alex's part");
        if (!comes)
        {
            await FamilySeed.PutInsideAsync(Factory, theirs, parent);
        }

        using var response = await HeldDeleteAsync(
            owner,
            parent,
            () => comes ? FamilySeed.PutInsideAsync(Factory, theirs, parent) : FamilySeed.TakeOutAsync(Factory, theirs),
            mine);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        var rows = await RowsAsync(Factory, mine, theirs);
        rows[mine].DeletedWithId.ShouldBe(parent);
        rows[theirs].DeletedAt.ShouldBeNull();
        rows[theirs].ParentId.ShouldBeNull();
        // Asked for once, then again when the delete started over with the new list.
        _asked.Count(name => name == LiveKeys.PresentLock(parent)).ShouldBe(2);
    }

    [Test]
    public async Task Delete_WhenTheParentsOwnerTakesTheDeckOutMeanwhile_ShouldStillDeleteIt()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        using var other = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var theirs = await InsideAsync(Factory, other, parent, "Alex's part");

        using var response = await HeldDeleteAsync(other, theirs, () => FamilySeed.TakeOutAsync(Factory, theirs));

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, theirs))[theirs].DeletedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Delete_WhenTwoDeletesOfTheSameParentOverlap_ShouldDeleteTheFamilyOnce()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        _afterLock.Arm($"lock-after:{LiveKeys.PresentLock(new[] { parent, inside }.Order(StringComparer.Ordinal).First())}");
        var first = DeleteAsync(owner, parent, inside);
        await _afterLock.EnteredAsync();
        _beforeLock.Arm(LiveKeys.PresentLock(new[] { parent, inside }.Order(StringComparer.Ordinal).First()));
        var second = DeleteAsync(owner, parent, inside);
        await _beforeLock.EnteredAsync();
        _beforeLock.Release();
        _afterLock.Release();

        await Bounded.AwaitAsync(Task.WhenAll(first, second), "both deletes");
        using var firstResult = await first;
        using var secondResult = await second;

        firstResult.StatusCode.ShouldBe(HttpStatusCode.NoContent, await firstResult.Content.ReadAsStringAsync());
        secondResult.StatusCode.ShouldBe(HttpStatusCode.NotFound, await secondResult.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, parent, inside)).Values.ShouldAllBe(d => d.Revision == 1);
    }

    [Test]
    public async Task Restore_WhenWhatWentWithTheParentChangesAfterTheFirstRead_ShouldRefuseAndWriteNothing()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var first = await InsideAsync(Factory, owner, parent, "Part one");
        var late = await SharingApi.CreateDeckAsync(owner, "Late arrival");
        using var deleted = await DeleteAsync(owner, parent, first);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
        _beforeLock.Arm(LiveKeys.PresentLock(new[] { parent, first }.Order(StringComparer.Ordinal).First()));
        var restoring = RestoreAsync(owner, parent);
        await _beforeLock.EnteredAsync();
        // Restored elsewhere, given one more deck, and deleted again: it went with two decks now.
        using var restored = await RestoreAsync(owner, parent);
        restored.StatusCode.ShouldBe(HttpStatusCode.NoContent, await restored.Content.ReadAsStringAsync());
        await FamilySeed.PutInsideAsync(Factory, late, parent);
        using var again = await DeleteAsync(owner, parent, first, late);
        again.StatusCode.ShouldBe(HttpStatusCode.NoContent, await again.Content.ReadAsStringAsync());
        var before = await StoredAsync(parent, first, late);

        _beforeLock.Release();
        await Bounded.AwaitAsync(restoring, "held restore");
        using var response = await restoring;

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict, await response.Content.ReadAsStringAsync());
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString()
            .ShouldBe("This deck changed since you last looked. Try again.");
        (await StoredAsync(parent, first, late)).ShouldBe(before);
    }

    [Test]
    public async Task Restore_WhenALiveDeckNamingItIsTakenOutAfterTheFirstRead_ShouldRefuseAndWriteNothing()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var named = await InsideAsync(Factory, owner, parent, "Part one");
        // As a server without families deletes it: the deck inside stays live and still names it.
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Decks.SingleAsync(d => d.Id == parent)).DeletedAt = Clock.GetUtcNow();
            await db.SaveChangesAsync();
        }
        _beforeLock.Arm(LiveKeys.PresentLock(parent));
        var restoring = RestoreAsync(owner, parent);
        await _beforeLock.EnteredAsync();
        await FamilySeed.TakeOutAsync(Factory, named);
        var before = await StoredAsync(parent, named);

        _beforeLock.Release();
        await Bounded.AwaitAsync(restoring, "held restore");
        using var response = await restoring;

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict, await response.Content.ReadAsStringAsync());
        (await StoredAsync(parent, named)).ShouldBe(before);
    }

    private static Task<HttpResponseMessage> RestoreAsync(HttpClient client, string deck)
        => client.PostAsJsonAsync($"/api/decks/{deck}/restore", new { confirmed = true });

    private async Task<List<(string Id, DateTimeOffset? DeletedAt, string? DeletedWithId, string? ParentId, long Revision)>> StoredAsync(params string[] decks)
    {
        var rows = await RowsAsync(Factory, decks);
        return decks.Select(id => (id, rows[id].DeletedAt, rows[id].DeletedWithId, rows[id].ParentId, rows[id].Revision)).ToList();
    }

    private async Task<HttpResponseMessage> HeldDeleteAsync(HttpClient client, string deck, Func<Task> meanwhile, params string[] inside)
    {
        var ids = inside.Append(deck).Order(StringComparer.Ordinal).ToArray();
        _beforeLock.Arm(LiveKeys.PresentLock(ids[0]));
        var deleting = DeleteAsync(client, deck, inside);
        await _beforeLock.EnteredAsync();
        await meanwhile();
        _beforeLock.Release();
        await Bounded.AwaitAsync(deleting, "held delete");
        return await deleting;
    }

    // The gate is replaced for each test, while the host and its locks stay.
    private sealed class BeforeLocks(ILiveLocks inner, Func<Gate> gate, ConcurrentQueue<string> asked) : ILiveLocks
    {
        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            asked.Enqueue(name);
            await gate().PassAsync(name);
            return await inner.AcquireAsync(name, ct);
        }
    }

    private sealed class CurrentAfterLocks(ILiveLocks inner, Func<Gate> gate) : ILiveLocks
    {
        public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
            => new GatedAfterLocks(inner, gate()).AcquireAsync(name, ct);
    }
}
