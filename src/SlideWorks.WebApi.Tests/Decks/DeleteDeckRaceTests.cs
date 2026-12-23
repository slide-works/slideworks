using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.ScaleOut;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Decks;

[TestFixture]
[CancelAfter(120000)]
public class DeleteDeckRaceTests
{
    private readonly FakeTimeProvider _clock = new(TimeProvider.System.GetUtcNow());
    private Gate _beforeLock = null!;
    private Gate _afterLock = null!;
    private Gate _started = null!;

    [SetUp]
    public void NewGates()
    {
        _beforeLock = new Gate();
        _afterLock = new Gate();
        _started = new Gate();
    }

    [TearDown]
    public void ReleaseGates()
    {
        _beforeLock.Release();
        _afterLock.Release();
        _started.Release();
    }

    [Test]
    public async Task JoinPresentation_WhenDeleteWinsBeforeThePresentationLock_ShouldRefuseWithoutCreatingAConnection()
    {
        await using var pods = await StartAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await using var presenter = await PresentationStates.ConnectAsync(pods.B.Factory, TestUser.Sam);
        try
        {
            _beforeLock.Arm(LiveKeys.PresentLock(deck));
            var joining = presenter.JoinAsync(deck, "deleted-before-join");
            await _beforeLock.EnteredAsync();

            using var deleted = await DeleteAsync(owner, deck);
            deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
            _beforeLock.Release();

            var refused = await Should.ThrowAsync<HubException>(() => FinishAsync(joining));
            refused.Message.ShouldContain(DeckHub.DECK_NOT_FOUND);
            (await pods.B.Services.GetRequiredService<IPresentations>().GetAsync(deck)).ShouldBeNull();
            using var page = await owner.GetAsync($"/api/decks/{deck}");
            page.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        }
        finally
        {
            ReleaseGates();
        }
    }

    [Test]
    public async Task JoinPresentation_WhenJoinHoldsTheLockBeforeDelete_ShouldKeepTheConnectionAndRefuseDeletion()
    {
        await using var pods = await StartAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var before = await owner.GetStringAsync($"/api/decks/{deck}");
        await using var presenter = await PresentationStates.ConnectAsync(pods.B.Factory, TestUser.Sam);
        try
        {
            _afterLock.Arm($"lock-after:{LiveKeys.PresentLock(deck)}");
            var joining = presenter.JoinAsync(deck, "joined-before-delete");
            await _afterLock.EnteredAsync();
            _beforeLock.Arm(LiveKeys.PresentLock(deck));
            var deleting = DeleteAsync(owner, deck);
            await _beforeLock.EnteredAsync();
            _beforeLock.Release();
            _afterLock.Release();

            var joined = await FinishAsync(joining);
            using var deleted = await FinishAsync(deleting);

            deleted.StatusCode.ShouldBe(HttpStatusCode.Conflict, await deleted.Content.ReadAsStringAsync());
            PresentationStates.ClientIds(joined.GetProperty("state")).ShouldBe(["joined-before-delete"]);
            var state = await pods.A.Services.GetRequiredService<IPresentations>().GetAsync(deck);
            state.ShouldNotBeNull().Connected.Select(c => c.ClientId).ShouldBe(["joined-before-delete"]);
            (await owner.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
        }
        finally
        {
            ReleaseGates();
        }
    }

    [Test]
    public async Task JoinPresentation_WhenDeletionLosesItsRedisLeaseBeforeSaving_ShouldRefuseWithoutCreatingAConnection()
    {
        string? expiredLease = null;
        var deckLocks = new AdvisoryLockWatch();
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            services.ConfigureAppDbContext(options => options.AddInterceptors(new DeletionSaveGate(_beforeLock), deckLocks));
            services.Decorate<ILiveLocks>((_, inner) => new LeaseBypassLocks(inner,
                name => Volatile.Read(ref expiredLease) == name && Interlocked.Exchange(ref expiredLease, null) == name));
        });
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await using var presenter = await PresentationStates.ConnectAsync(pods.B.Factory, TestUser.Sam);
        try
        {
            deckLocks.Watch($"deck:{deck}");
            _beforeLock.Arm(deck);
            var deleting = DeleteAsync(owner, deck);
            await _beforeLock.EnteredAsync();

            Volatile.Write(ref expiredLease, LiveKeys.PresentLock(deck));
            var joining = presenter.JoinAsync(deck, "joined-after-lease-loss");
            await Bounded.AwaitAsync(Task.WhenAny(joining, deckLocks.SecondAsked), "join's deck-lock attempt or completion");
            Volatile.Read(ref expiredLease).ShouldBeNull();
            _beforeLock.Release();

            using var deleted = await FinishAsync(deleting);
            deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
            var refused = await Should.ThrowAsync<HubException>(() => FinishAsync(joining));
            refused.Message.ShouldContain(DeckHub.DECK_NOT_FOUND);
            (await pods.A.Services.GetRequiredService<IPresentations>().GetAsync(deck)).ShouldBeNull();
            using var page = await owner.GetAsync($"/api/decks/{deck}");
            page.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        }
        finally
        {
            ReleaseGates();
        }
    }

    [Test]
    public async Task GoLive_WhenDeleteWinsBeforeThePresentationLock_ShouldRefuseWithoutCreatingPresentationOrSession()
    {
        await using var pods = await StartAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        using var deletingOwner = pods.A.ClientFor(TestUser.Sam);
        using var startingOwner = pods.B.ClientFor(TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        try
        {
            _beforeLock.Arm(LiveKeys.PresentLock(deck));
            var starting = startingOwner.PostAsync($"/api/decks/{deck}/live", null);
            await _beforeLock.EnteredAsync();

            using var deleted = await DeleteAsync(deletingOwner, deck);
            deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
            _beforeLock.Release();
            using var started = await FinishAsync(starting);

            started.StatusCode.ShouldBe(HttpStatusCode.NotFound, await started.Content.ReadAsStringAsync());
            (await pods.A.Services.GetRequiredService<IPresentations>().GetAsync(deck)).ShouldBeNull();
            (await HasAudienceSessionAsync(pods.B, deck)).ShouldBeFalse();
        }
        finally
        {
            ReleaseGates();
        }
    }

    [Test]
    public async Task GoLive_WhenDeleteWinsAfterPresentationStart_ShouldRefuseWithoutOpeningAnAudienceSession()
    {
        await using var pods = await StartAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        using var deletingOwner = pods.A.ClientFor(TestUser.Sam);
        using var startingOwner = pods.B.ClientFor(TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        try
        {
            _started.Arm(deck);
            var starting = startingOwner.PostAsync($"/api/decks/{deck}/live", null);
            await _started.EnteredAsync();
            var presentation = await pods.A.Services.GetRequiredService<IPresentations>().GetAsync(deck);
            presentation.ShouldNotBeNull().Connected.ShouldBeEmpty();

            using var deleted = await DeleteAsync(deletingOwner, deck);
            deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
            _started.Release();
            using var started = await FinishAsync(starting);

            started.StatusCode.ShouldBe(HttpStatusCode.NotFound, await started.Content.ReadAsStringAsync());
            (await HasAudienceSessionAsync(pods.A, deck)).ShouldBeFalse();
            using var page = await startingOwner.GetAsync($"/api/decks/{deck}");
            page.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        }
        finally
        {
            ReleaseGates();
        }
    }

    [Test]
    public async Task Delete_WhenGoLiveWinsWhileDeletionIsWaiting_ShouldRefuseAndKeepTheAudienceLive()
    {
        await using var pods = await StartAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        using var deletingOwner = pods.A.ClientFor(TestUser.Sam);
        using var startingOwner = pods.B.ClientFor(TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        try
        {
            _beforeLock.Arm(LiveKeys.PresentLock(deck));
            var deleting = DeleteAsync(deletingOwner, deck);
            await _beforeLock.EnteredAsync();

            using var started = await startingOwner.PostAsync($"/api/decks/{deck}/live", null);
            started.StatusCode.ShouldBe(HttpStatusCode.OK, await started.Content.ReadAsStringAsync());
            var before = await startingOwner.GetStringAsync($"/api/decks/{deck}");
            var liveBefore = await startingOwner.GetStringAsync($"/api/decks/{deck}/live");
            _beforeLock.Release();
            using var deleted = await FinishAsync(deleting);

            deleted.StatusCode.ShouldBe(HttpStatusCode.Conflict, await deleted.Content.ReadAsStringAsync());
            (await deletingOwner.GetStringAsync($"/api/decks/{deck}")).ShouldBe(before);
            (await deletingOwner.GetStringAsync($"/api/decks/{deck}/live")).ShouldBe(liveBefore);
            (await HasAudienceSessionAsync(pods.A, deck)).ShouldBeTrue();
        }
        finally
        {
            ReleaseGates();
        }
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Restore_WhenOverlappingDeletion_ShouldApplyBothInLockOrder(bool deleteFirst)
    {
        await using var pods = await StartAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        using var firstOwner = pods.A.ClientFor(TestUser.Sam);
        using var secondOwner = pods.B.ClientFor(TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        if (!deleteFirst)
        {
            using var removed = await DeleteAsync(firstOwner, deck);
            removed.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        }
        try
        {
            _afterLock.Arm($"lock-after:{LiveKeys.PresentLock(deck)}");
            var first = deleteFirst
                ? DeleteAsync(firstOwner, deck)
                : firstOwner.PostAsJsonAsync($"/api/decks/{deck}/restore", new { confirmed = true });
            await _afterLock.EnteredAsync();
            _beforeLock.Arm(LiveKeys.PresentLock(deck));
            var second = deleteFirst
                ? secondOwner.PostAsJsonAsync($"/api/decks/{deck}/restore", new { confirmed = true })
                : DeleteAsync(secondOwner, deck);
            await _beforeLock.EnteredAsync();
            _beforeLock.Release();
            _afterLock.Release();
            using var firstResult = await FinishAsync(first);
            using var secondResult = await FinishAsync(second);

            firstResult.StatusCode.ShouldBe(HttpStatusCode.NoContent, await firstResult.Content.ReadAsStringAsync());
            secondResult.StatusCode.ShouldBe(HttpStatusCode.NoContent, await secondResult.Content.ReadAsStringAsync());
            using var page = await secondOwner.GetAsync($"/api/decks/{deck}");
            page.StatusCode.ShouldBe(deleteFirst ? HttpStatusCode.OK : HttpStatusCode.NotFound);
            var trash = await secondOwner.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/decks/trash");
            trash.GetProperty("decks").EnumerateArray().Any(d => d.GetProperty("id").GetString() == deck).ShouldBe(!deleteFirst);
        }
        finally
        {
            ReleaseGates();
        }
    }

    [Test]
    public async Task Restore_WhenTwoInstancesRestoreTogether_ShouldRestoreOnceAndRecordOneChange()
    {
        await using var pods = await StartAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        using var firstOwner = pods.A.ClientFor(TestUser.Sam);
        using var secondOwner = pods.B.ClientFor(TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var removed = await DeleteAsync(firstOwner, deck);
        removed.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        try
        {
            _afterLock.Arm($"lock-after:{LiveKeys.PresentLock(deck)}");
            var first = firstOwner.PostAsJsonAsync($"/api/decks/{deck}/restore", new { confirmed = true });
            await _afterLock.EnteredAsync();
            _beforeLock.Arm(LiveKeys.PresentLock(deck));
            var second = secondOwner.PostAsJsonAsync($"/api/decks/{deck}/restore", new { confirmed = true });
            await _beforeLock.EnteredAsync();
            _beforeLock.Release();
            _afterLock.Release();
            using var firstResult = await FinishAsync(first);
            using var secondResult = await FinishAsync(second);

            firstResult.StatusCode.ShouldBe(HttpStatusCode.NoContent, await firstResult.Content.ReadAsStringAsync());
            secondResult.StatusCode.ShouldBe(HttpStatusCode.NotFound, await secondResult.Content.ReadAsStringAsync());
            var page = await secondOwner.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/decks/{deck}");
            page.GetProperty("revision").GetInt64().ShouldBe(2);
            page.GetProperty("activity").EnumerateArray().Count(a => a.GetProperty("summary").GetString() == "restored the deck").ShouldBe(1);
        }
        finally
        {
            ReleaseGates();
        }
    }

    private Task<TwoInstances> StartAsync()
        => TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            services.Decorate<ILiveLocks>((_, inner) => new BeforePresentationLocks(new GatedAfterLocks(inner, _afterLock), _beforeLock));
            services.AddSingleton<IPresentationObserver>(new PresentationStartGate(_started));
        });

    private static async Task<HttpResponseMessage> DeleteAsync(HttpClient owner, string deck)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}")
        {
            Content = JsonContent.Create(new { confirmed = true }),
        };
        return await owner.SendAsync(request);
    }

    private static async Task<T> FinishAsync<T>(Task<T> task)
    {
        await Bounded.AwaitAsync(task, "lifecycle request");
        return await task;
    }

    private static async Task<bool> HasAudienceSessionAsync(TwoInstances.Instance pod, string deck)
    {
        using var scope = pod.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.AudienceSessions.AnyAsync(s => s.DeckId == deck);
    }

    private sealed class DeletionSaveGate(Gate gate) : SaveChangesInterceptor
    {
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context is { } db)
            {
                foreach (var entry in db.ChangeTracker.Entries<Deck>().Where(e => e.State == EntityState.Modified && e.Entity.DeletedAt != null))
                {
                    await gate.PassAsync(entry.Entity.Id);
                }
            }
            return result;
        }
    }

    private sealed class LeaseBypassLocks(ILiveLocks inner, Func<string, bool> bypass) : ILiveLocks
    {
        public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
            => bypass(name) ? Task.FromResult<IAsyncDisposable>(new ExpiredLease()) : inner.AcquireAsync(name, ct);

        private sealed class ExpiredLease : IAsyncDisposable
        {
            public ValueTask DisposeAsync() => ValueTask.CompletedTask;
        }
    }

    private sealed class BeforePresentationLocks(ILiveLocks inner, Gate gate) : ILiveLocks
    {
        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            await gate.PassAsync(name);
            return await inner.AcquireAsync(name, ct);
        }
    }

    private sealed class PresentationStartGate(Gate gate) : IPresentationObserver
    {
        public Task OnChangedAsync(PresentationState state) => gate.PassAsync(state.DeckId);
    }
}
