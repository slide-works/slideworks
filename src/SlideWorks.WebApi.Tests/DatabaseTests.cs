using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Guards;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests;

[TestFixture]
public class DatabaseTests : ApiTestFixture
{
    // These tests are about the app migrating a new file at startup.
    protected override bool StartsOnMigratedDatabase => false;

    private static readonly string[] SW1_TABLES =
    [
        "Users", "Decks", "Slides", "ActivityEntries", "DeckViewers", "DeckImages",
        "OAuthClients", "OAuthRequests", "OAuthCodes", "AgentTokens", "AudienceSessions", "AudienceJoins",
    ];

    [Test]
    public async Task Startup_WhenAppBoots_AppliesMigrationsToTheConfiguredSqliteFile()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        (await db.Database.GetAppliedMigrationsAsync()).ShouldNotBeEmpty();
        (await db.Database.GetPendingMigrationsAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task Startup_WhenFreshDatabase_ShouldApplyEveryMigration()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var applied = (await db.Database.GetAppliedMigrationsAsync()).ToList();

        var files = MigrationFiles();
        files.ShouldNotBeEmpty();
        applied.ShouldBe(files, "every migration file must be applied: check that it has its [Migration] attribute and its [DbContext]");
    }

    [Test]
    [SqliteOnly("reads sqlite_master")]
    public async Task Startup_WhenFreshDatabase_ShouldCreateEverySw1Table()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var tables = await db.Database
            .SqlQueryRaw<string>("SELECT name AS Value FROM sqlite_master WHERE type = 'table'")
            .ToListAsync();

        foreach (var table in SW1_TABLES)
        {
            tables.ShouldContain(table);
        }
        tables.ShouldNotContain("Notes");
    }

    // The migrations of the tier's context, by file name: a migration's id is the name of its file.
    private static List<string> MigrationFiles()
    {
        var folder = Path.Combine(ProductionSource.WebApiDirectory(), "Migrations", TestDb.IsPostgres ? "Postgres" : string.Empty);
        return Directory.EnumerateFiles(folder, "*.cs")
            .Select(file => Path.GetFileNameWithoutExtension(file))
            .Where(name => char.IsAsciiDigit(name[0]) && !name.EndsWith(".Designer", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal)
            .ToList();
    }
}
