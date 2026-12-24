using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// Builds a database as it was before Sw1614TeamDirectory, on the run's own database kind, with rows in it, then applies the
// migration. No host starts: a migration can only be tested against rows that already exist, so these rows go in with SQL.
[TestFixture]
public class TeamDirectoryMigrationTests
{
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
    public async Task Migration_WhenAShareEmailExists_ShouldKeepItAsADeck()
    {
        await using AppDbContext db = _postgres is null
            ? new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite($"Data Source={_dbPath}").Options)
            : new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(_postgres).Options);
        var migrator = db.GetService<IMigrator>();
        var all = db.Database.GetMigrations().ToList();
        var added = all.Single(m => m.EndsWith("_Sw1614TeamDirectory", StringComparison.Ordinal));
        await migrator.MigrateAsync(all[all.IndexOf(added) - 1]);
        var at = TimeProvider.System.GetUtcNow();
        // SQLite stores a time as the integer SqliteAppDbContext's converter makes.
        var time = _postgres is null ? new DateTimeOffsetToBinaryConverter().ConvertToProvider(at)! : at;
        var sam = Guid.NewGuid();
        var email = Guid.NewGuid();
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Users" ("Id", "Email", "Name", "NameSetByPerson", "GoogleSubject", "CreatedAt", "Access", "IsAdmin") VALUES ({0}, 'sam@team.example', 'Sam Rivera', {1}, 'sub-1', {2}, 'Approved', {1})""",
            sam, false, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "ShareEmails" ("Id", "RecipientEmail", "SharerId", "DeckId", "SentAt") VALUES ({0}, 'alex@team.example', {1}, '7Kq2xYp9LmQa', {2})""",
            email, sam, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Playbooks" ("Id", "OwnerId", "Name", "ShortName", "Purpose", "Prompt", "InputsJson", "Access", "Visibility", "Revision", "CreatedAt", "UpdatedAt", "UpdatedByName", "UpdatedVia") VALUES ('pbk_kept00000001', {0}, 'Name', 'kept', 'Purpose', 'Prompt', '[]', 'Named', 'Public', 1, {1}, {1}, 'Sam', 'Web')""",
            sam, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "PlaybookViewers" ("PlaybookId", "Email") VALUES ('pbk_kept00000001', 'alex@team.example')""");
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Pages" ("Id", "OwnerId", "Name", "ShortName", "Purpose", "Text", "Visibility", "Revision", "CreatedAt", "UpdatedAt", "UpdatedByName", "UpdatedVia") VALUES ('pg_kept00000001', {0}, 'Page', 'page', 'Purpose', 'Text', 'Private', 1, {1}, {1}, 'Sam', 'Web')""",
            sam, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "PlaybookParts" ("PlaybookId", "Position", "Kind", "PageId", "PageName") VALUES ('pbk_kept00000001', 0, 'Page', 'pg_kept00000001', 'Page')""");

        await migrator.MigrateAsync();

        var share = await db.ShareEmails.AsNoTracking().SingleAsync();
        (share.Id, share.ItemId, share.Kind, share.RecipientEmail, share.SharerId).ShouldBe((email, "7Kq2xYp9LmQa", ShareKind.Deck, "alex@team.example", sam));
        var user = await db.Users.AsNoTracking().SingleAsync();
        (user.CreatedByDirectory, user.InactiveByDirectory).ShouldBe((false, false));
        var playbook = await db.Playbooks.AsNoTracking().SingleAsync();
        (playbook.Name, playbook.Visibility, playbook.EveryoneCanEdit).ShouldBe(("Name", Visibility.Public, false));
        (await db.Pages.AsNoTracking().SingleAsync()).Text.ShouldBe("Text");
        (await db.PlaybookParts.AsNoTracking().SingleAsync()).PageId.ShouldBe("pg_kept00000001");
        (await db.PlaybookViewers.AsNoTracking().CountAsync()).ShouldBe(1);
        (await db.PlaybookPersonGrants.AsNoTracking().CountAsync()).ShouldBe(0);
        // The rebuilt checks take the new level, on playbooks and pages.
        (await db.Database.ExecuteSqlRawAsync("""UPDATE "Playbooks" SET "Visibility" = 'Named'""")).ShouldBe(1);
        (await db.Database.ExecuteSqlRawAsync("""UPDATE "Pages" SET "Visibility" = 'Named'""")).ShouldBe(1);
        var indexes = await db.Database.SqlQueryRaw<string>(_postgres is null
            ? "SELECT name AS \"Value\" FROM sqlite_master WHERE type = 'index' AND tbl_name = 'ShareEmails'"
            : "SELECT indexname::text AS \"Value\" FROM pg_indexes WHERE tablename = 'ShareEmails'").ToListAsync();
        indexes.ShouldContain("IX_ShareEmails_RecipientEmail_SentAt");
        if (_postgres is null)
        {
            (await db.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS \"Value\" FROM pragma_foreign_key_check").SingleAsync()).ShouldBe(0);
        }
        (await db.Database.GetPendingMigrationsAsync()).ShouldBeEmpty();
    }
}
