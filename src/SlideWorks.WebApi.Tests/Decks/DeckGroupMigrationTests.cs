using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Decks;

// Sw1922DeckGroups on a database as it was before it, on the run's own database kind, with a deck in it. No host starts,
// and the rows go in with SQL, as in TeamDirectoryMigrationTests.
[TestFixture]
public class DeckGroupMigrationTests
{
    private const string DECK = "7Kq2xYp9LmQa";

    private string _dbPath = null!;
    private string? _postgres;

    [SetUp]
    public void CreateDatabase()
    {
        _dbPath = Path.Combine(Path.GetTempPath(), $"sw-migration-{Guid.NewGuid():N}.db");
        _postgres = TestDb.IsPostgres ? TestDb.CreateEmpty() : null;
    }

    [TearDown]
    public void DeleteDatabase()
    {
        if (_postgres is not null)
        {
            TestDb.Drop(_postgres);
        }
        SqliteConnection.ClearAllPools();
        File.Delete(_dbPath);
    }

    [Test]
    public async Task Migrate_WhenDecksExist_ShouldKeepThemOutsideAnyParent()
    {
        await using AppDbContext db = _postgres is null
            ? new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite($"Data Source={_dbPath}").Options)
            : new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(_postgres).Options);
        var migrator = db.GetService<IMigrator>();
        var all = db.Database.GetMigrations().ToList();
        var added = all.Single(m => m.EndsWith("_Sw1922DeckGroups", StringComparison.Ordinal));
        await migrator.MigrateAsync(all[all.IndexOf(added) - 1]);
        var at = TimeProvider.System.GetUtcNow();
        // SQLite stores a time as the integer SqliteAppDbContext's converter makes.
        var time = _postgres is null ? new DateTimeOffsetToBinaryConverter().ConvertToProvider(at)! : at;
        var owner = Guid.NewGuid();
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Users" ("Id", "Email", "Name", "NameSetByPerson", "GoogleSubject", "CreatedAt", "Access", "IsAdmin", "CreatedByDirectory", "InactiveByDirectory") VALUES ({0}, 'sam@team.example', 'Sam Rivera', {1}, 'sub-1', {2}, 'Approved', {1}, {1}, {1})""",
            owner, false, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Decks" ("Id", "OwnerId", "Title", "Slug", "PartsJson", "Sharing", "Revision", "Template", "Palette", "Draft", "JoinCode", "CreatedAt", "UpdatedAt") VALUES ({0}, {1}, 'Talk', 'talk', '[]', 'Private', 4, 'talk', 'cobalt', {2}, '482913', {3}, {3})""",
            DECK, owner, false, time);

        await migrator.MigrateAsync();

        var deck = await db.Decks.AsNoTracking().SingleAsync();
        (deck.Id, deck.Title, deck.Revision).ShouldBe((DECK, "Talk", 4L));
        deck.ParentId.ShouldBeNull();
        deck.DeletedWithId.ShouldBeNull();
        (await db.DeckFolders.AsNoTracking().CountAsync()).ShouldBe(0);
        (await db.DeckPlacements.AsNoTracking().CountAsync()).ShouldBe(0);
        (await db.Database.GetPendingMigrationsAsync()).ShouldBeEmpty();
    }
}
