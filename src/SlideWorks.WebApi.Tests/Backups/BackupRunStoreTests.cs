using System.Data.Common;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ShipLean.Backups;
using ShipLean.Backups.Testing.Runs;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Backups;

// The package's promises of a run store, over the app's own tables on the tier's database.
[TestFixture]
public sealed class BackupRunStoreTests : BackupRunStoreContract
{
    private const string DESTINATION = "made-up-destination";

    private string _dbPath = null!;
    private WebApplicationFactory<ApiMarker> _factory = null!;

    [OneTimeSetUp]
    public void CreateApp()
    {
        _dbPath = TestAppFactory.NewDatabasePath();
        if (!TestDb.IsPostgres)
        {
            SqliteTemplate.WriteTo(_dbPath);
        }

        _factory = TestAppFactory.Create(_dbPath, new FakeTimeProvider());
    }

    [OneTimeTearDown]
    public void DisposeApp()
    {
        _factory.Dispose();
        TestAppFactory.DeleteDatabase(_dbPath);
    }

    [Test]
    public async Task ClaimPrune_WhenAnUpdateFails_ShouldLeaveEveryRowForTheNextClaim()
    {
        var store = await CreateAsync();
        var start = new FakeTimeProvider().GetUtcNow();
        var ids = new List<Guid>();
        for (var day = 0; day < 4; day++)
        {
            ids.Add(await AddSucceededAsync(store, start.AddDays(day)));
        }

        var failing = new FailSecondPrune();
        await using var broken = _factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(
            services => services.ConfigureAppDbContext(options => options.AddInterceptors(failing))));
        var brokenStore = broken.Services.GetRequiredService<IBackupRunStore>();

        await Should.ThrowAsync<Exception>(() => brokenStore.ClaimPruneAsync(DESTINATION, 1, start.AddDays(4), default));
        var claimed = await store.ClaimPruneAsync(DESTINATION, 1, start.AddDays(5), default);

        failing.Updates.ShouldBe(2);
        claimed.Select(r => r.Id).ShouldBe(ids.Take(3), ignoreOrder: true);
    }

    private static async Task<Guid> AddSucceededAsync(IBackupRunStore store, DateTimeOffset at)
    {
        var run = new BackupRun(
            Guid.NewGuid(), BackupTriggerKind.Manual, BackupRunState.Running, null, at, null, null, 1, null, null, null, null,
            null, null, null, "test-host", DESTINATION);
        (await store.TryAddRunningAsync(run, default)).ShouldBeNull();
        (await store.RecordDatabaseAsync(run.Id, $"made-up/{run.Id}", 1, default)).ShouldBeTrue();
        (await store.SucceedAsync(run.Id, new BackupOutcome(0, 0, 0), at, default)).ShouldBeTrue();
        return run.Id;
    }

    protected override async Task<IBackupRunStore> CreateAsync()
    {
        await using var scope = _factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().BackupRuns.ExecuteDeleteAsync();
        return _factory.Services.GetRequiredService<IBackupRunStore>();
    }

    protected override async Task<int> CountRowsAsync(IBackupRunStore store)
    {
        await using var scope = _factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().BackupRuns.CountAsync();
    }

    // Fails the second of a claim's updates, as a database that drops out half way would.
    private sealed class FailSecondPrune : DbCommandInterceptor
    {
        public int Updates { get; private set; }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (command.CommandText.Contains("\"PrunedAt\" =", StringComparison.Ordinal) && ++Updates == 2)
            {
                throw new InvalidOperationException("The database dropped out.");
            }

            return ValueTask.FromResult(result);
        }
    }
}
