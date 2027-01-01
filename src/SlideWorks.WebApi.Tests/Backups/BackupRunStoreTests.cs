using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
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
}
