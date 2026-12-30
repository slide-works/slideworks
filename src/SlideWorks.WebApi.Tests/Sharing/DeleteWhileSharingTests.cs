using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Sharing;

[TestFixture]
public class DeleteWhileSharingTests : ApiTestFixture
{
    private Gate _ownership = new();
    private Gate _deletion = new();
    private Gate _notification = new();
    private readonly AdvisoryLockWatch _locks = new();
    private readonly ConcurrentQueue<ShareNotice> _notices = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .ConfigureAppDbContext(options => options.AddInterceptors(_locks, new DeletionSaveGate(() => _deletion)))
        .AddScoped<DeckAccess>()
        .AddScoped<IDeckAccess>(provider => new OwnerCheckedDeckAccess(provider.GetRequiredService<DeckAccess>(), _ownership))
        .AddSingleton<IShareNotifier>(new RecordingNotifier(_notices, () => _notification));

    [SetUp]
    public void NewGates()
    {
        _ownership = new Gate();
        _deletion = new Gate();
        _notification = new Gate();
        _notices.Clear();
    }

    [TearDown]
    public void ReleaseGates()
    {
        _ownership.Release();
        _deletion.Release();
        _notification.Release();
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Sharing_WhenDeletionWinsDeckLock_ShouldReturnDeckNotFoundAndWriteNothing(bool mcp)
    {
        if (!TestDb.IsPostgres)
        {
            Assert.Ignore("Postgres only: SQLite BEGIN IMMEDIATE serialises sharing and deletion before ownership is checked.");
        }
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        _locks.Watch($"deck:{deck}");
        _deletion.Arm(deck);
        var deleting = DeleteAsync(deck);
        try
        {
            await _deletion.EnteredAsync();
            _ownership.Arm(deck);
            var sharing = ShareAsync(agent, deck, mcp);
            await await Task.WhenAny(_ownership.EnteredAsync(), _locks.SecondAsked);
            _deletion.Release();
            await Bounded.AwaitAsync(deleting, "deletion committing", Gate.DefaultLimit);
            using var deleted = await deleting;
            deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
            var before = await StoredAsync(deck);
            using var events = DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

            _ownership.Release();
            var result = await sharing;

            if (mcp)
            {
                result.IsError.ShouldBeTrue(result.Body);
                result.Body.ShouldBe("Deck not found");
            }
            else
            {
                result.Status.ShouldBe(HttpStatusCode.NotFound, result.Body);
                JsonDocument.Parse(result.Body).RootElement.GetProperty("error").GetString().ShouldBe("Deck not found");
            }
            (await StoredAsync(deck)).ShouldBe(before);
            _notices.ShouldBeEmpty();
            (await events.BeforeMarkerAsync()).ShouldBeEmpty();
        }
        finally
        {
            ReleaseGates();
        }
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Sharing_WhenDeletedAfterCommitBeforeResponse_ShouldReturnDeckNotFound(bool mcp)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        _notification.Arm(deck);
        var sharing = ShareAsync(agent, deck, mcp);
        try
        {
            await _notification.EnteredAsync();
            using var deleted = await DeleteAsync(deck);
            deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
            var before = await StoredAsync(deck);

            _notification.Release();
            var result = await sharing;

            if (mcp)
            {
                result.IsError.ShouldBeTrue(result.Body);
                result.Body.ShouldBe("Deck not found");
            }
            else
            {
                result.Status.ShouldBe(HttpStatusCode.NotFound, result.Body);
                JsonDocument.Parse(result.Body).RootElement.GetProperty("error").GetString().ShouldBe("Deck not found");
            }
            (await StoredAsync(deck)).ShouldBe(before);
            _notices.ShouldHaveSingleItem().ItemId.ShouldBe(deck);
        }
        finally
        {
            ReleaseGates();
        }
    }

    private async Task<(HttpStatusCode? Status, bool IsError, string Body)> ShareAsync(McpTestClient agent, string deck, bool mcp)
    {
        if (mcp)
        {
            var (isError, result) = await agent.CallToolAsync("set_sharing", new { deck, level = "named", viewers = new[] { TestUser.Alex.Email } });
            return (null, isError, result.ValueKind == JsonValueKind.String ? result.GetString().ShouldNotBeNull() : result.ToString());
        }
        using var response = await Client.PutAsJsonAsync($"/api/decks/{deck}/sharing", new { level = "named", viewers = new[] { TestUser.Alex.Email } });
        return (response.StatusCode, !response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
    }

    private async Task<HttpResponseMessage> DeleteAsync(string deck)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}")
        {
            Content = JsonContent.Create(new { confirmed = true }),
        };
        return await Client.SendAsync(request);
    }

    private async Task<string> StoredAsync(string deck)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return JsonSerializer.Serialize(new
        {
            Deck = await db.Decks.IgnoreQueryFilters().AsNoTracking().SingleAsync(d => d.Id == deck),
            Viewers = await db.DeckViewers.AsNoTracking().Where(v => v.DeckId == deck).OrderBy(v => v.Email).ToListAsync(),
            Recipients = await db.ShareRecipients.AsNoTracking().OrderBy(r => r.Id).ToListAsync(),
            Activity = await db.ActivityEntries.AsNoTracking().Where(a => a.DeckId == deck).OrderBy(a => a.Id).ToListAsync(),
        });
    }

    private sealed class OwnerCheckedDeckAccess(DeckAccess inner, Gate gate) : IDeckAccess
    {
        public Task<bool> CanViewAsync(string deckId, ICurrentActor actor) => inner.CanViewAsync(deckId, actor);

        public Task<bool> CanEditAsync(string deckId, ICurrentActor actor) => inner.CanEditAsync(deckId, actor);

        public Task<bool> CanCommentAsync(string deckId, ICurrentActor actor) => inner.CanCommentAsync(deckId, actor);

        public Task<bool> CanPresentAsync(string deckId, ICurrentActor actor) => inner.CanPresentAsync(deckId, actor);

        public Task<IReadOnlySet<string>> PresentableAsync(IReadOnlyCollection<string> deckIds, ICurrentActor actor) => inner.PresentableAsync(deckIds, actor);

        public Task<bool> IsDeletedOwnerAsync(string deckId, ICurrentActor actor) => inner.IsDeletedOwnerAsync(deckId, actor);

        public async Task<bool> IsOwnerAsync(string deckId, ICurrentActor actor)
        {
            var owner = await inner.IsOwnerAsync(deckId, actor);
            if (owner)
            {
                await gate.PassAsync(deckId);
            }
            return owner;
        }
    }

    private sealed class DeletionSaveGate(Func<Gate> gate) : SaveChangesInterceptor
    {
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context is { } db)
            {
                foreach (var entry in db.ChangeTracker.Entries<Deck>().Where(e => e.State == EntityState.Modified && e.Entity.DeletedAt != null))
                {
                    await gate().PassAsync(entry.Entity.Id);
                }
            }
            return result;
        }
    }

    private sealed class RecordingNotifier(ConcurrentQueue<ShareNotice> notices, Func<Gate> gate) : IShareNotifier
    {
        public async Task QueueAsync(ShareNotice notice)
        {
            notices.Enqueue(notice);
            await gate().PassAsync(notice.ItemId);
        }
    }
}
