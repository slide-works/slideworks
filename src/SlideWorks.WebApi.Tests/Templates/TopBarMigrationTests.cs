using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.Core.Look.Manifest;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Templates;

// Sw1830TopBarOn on a database as it was before it, on the run's own database kind, with stored manifests in it. No host
// starts, and the rows go in with SQL, as in TeamDirectoryMigrationTests.
[TestFixture]
public class TopBarMigrationTests
{
    private const string TEMPLATE = "tpl_topbar000001";
    private const string DECK = "7Kq2xYp9LmQa";
    private const string DECK_CHROME = """{"topBar":"none"}""";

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
    public async Task Migration_WhenStoredManifestsSayNoTopBar_ShouldTurnItOnAndChangeNothingElse()
    {
        await using var db = Context();
        var (migrator, before) = Migrator(db);
        await migrator.MigrateAsync(before);
        var time = Now();
        await SeedTemplateAsync(db, time);
        var none = await ManifestAsync("none");
        var accent = await ManifestAsync("accent");
        // A draft, two published versions and one that already had the bar; the template is archived.
        await SeedVersionAsync(db, 0, none);
        await SeedVersionAsync(db, 1, none);
        await SeedVersionAsync(db, 2, accent);
        await SeedVersionAsync(db, 3, none.ReplaceLineEndings("").Replace(" ", "", StringComparison.Ordinal));
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Decks" ("Id", "OwnerId", "Title", "Slug", "PartsJson", "Sharing", "Revision", "Template", "TemplateVersion", "Palette", "ChromeJson", "Draft", "JoinCode", "CreatedAt", "UpdatedAt") SELECT {0}, "OwnerId", 'Talk', 'talk', '[]', 'Private', 4, "Id", 1, 'template', {1}, {2}, 'ABC234', {3}, {3} FROM "Templates" """,
            DECK, DECK_CHROME, false, time);

        await migrator.MigrateAsync();

        var stored = await db.TemplateVersions.AsNoTracking().OrderBy(v => v.Version).Select(v => v.ManifestJson).ToListAsync();
        stored[0].ShouldBe(accent);
        stored[1].ShouldBe(accent);
        stored[2].ShouldBe(accent);
        stored[3].ShouldContain("\"topBar\":\"accent\"");
        var deck = await db.Decks.AsNoTracking().SingleAsync();
        (deck.ChromeJson, deck.Revision).ShouldBe((DECK_CHROME, 4L));
        (await db.Templates.AsNoTracking().SingleAsync()).Revision.ShouldBe(7L);
    }

    [Test]
    public async Task Migration_WhenAStoredManifestIsBrokenOrIncomplete_ShouldLeaveIt()
    {
        await using var db = Context();
        var (migrator, before) = Migrator(db);
        await migrator.MigrateAsync(before);
        await SeedTemplateAsync(db, Now());
        string[] odd =
        [
            """{"chrome": {"topBar": "none" """,
            "",
            "not json",
            """["topBar", "none"]""",
            """{"topBar": "none"}""",
            """{"chrome": "none"}""",
            """{"chrome": {"tracker": true}}""",
            """{"chrome": {"topBar": "accent"}, "label": "\"topBar\": \"none\""}""",
        ];
        for (var version = 0; version < odd.Length; version++)
        {
            await SeedVersionAsync(db, version, odd[version]);
        }
        // One good row after them shows the rows before it did not stop the migration.
        await SeedVersionAsync(db, odd.Length, """{"chrome": {"topBar": "none"}}""");

        await migrator.MigrateAsync();

        var stored = await db.TemplateVersions.AsNoTracking().OrderBy(v => v.Version).Select(v => v.ManifestJson).ToListAsync();
        stored.ShouldBe([.. odd, """{"chrome": {"topBar": "accent"}}"""]);
    }

    [Test]
    public async Task Migration_WhenTheDatabaseIsEmpty_ShouldApply()
    {
        await using var db = Context();

        await db.GetService<IMigrator>().MigrateAsync();

        (await db.Database.GetPendingMigrationsAsync()).ShouldBeEmpty();
    }

    private AppDbContext Context() => _postgres is null
        ? new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite($"Data Source={_dbPath}").Options)
        : new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(_postgres).Options);

    // The migrator and the name of the migration just before Sw1830TopBarOn.
    private static (IMigrator Migrator, string Before) Migrator(AppDbContext db)
    {
        var all = db.Database.GetMigrations().ToList();
        var added = all.Single(m => m.EndsWith("_Sw1830TopBarOn", StringComparison.Ordinal));
        return (db.GetService<IMigrator>(), all[all.IndexOf(added) - 1]);
    }

    // SQLite stores a time as the integer SqliteAppDbContext's converter makes.
    private object Now()
    {
        var at = TimeProvider.System.GetUtcNow();
        return _postgres is null ? new DateTimeOffsetToBinaryConverter().ConvertToProvider(at)! : at;
    }

    private static async Task SeedTemplateAsync(AppDbContext db, object time)
    {
        var owner = Guid.NewGuid();
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Users" ("Id", "Email", "Name", "NameSetByPerson", "GoogleSubject", "CreatedAt", "Access", "IsAdmin", "CreatedByDirectory", "InactiveByDirectory") VALUES ({0}, 'sam@team.example', 'Sam Rivera', {1}, 'sub-1', {2}, 'Approved', {1}, {1}, {1})""",
            owner, false, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Templates" ("Id", "OwnerId", "Name", "Access", "Revision", "CreatedAt", "UpdatedAt", "ArchivedAt") VALUES ({0}, {1}, 'Seeded', 'Private', 7, {2}, {2}, {2})""",
            TEMPLATE, owner, time);
    }

    private static Task<int> SeedVersionAsync(AppDbContext db, int version, string manifest) => db.Database.ExecuteSqlRawAsync(
        """INSERT INTO "TemplateVersions" ("TemplateId", "Version", "ManifestJson") VALUES ({0}, {1}, {2})""",
        TEMPLATE, version, manifest);

    // The contract's sample as ManifestJson stores it, with that top bar, and a purpose that quotes the text the
    // migration edits.
    private static async Task<string> ManifestAsync(string topBar)
    {
        var sample = ManifestJson.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "..", "template-manifest.sample.json"))).Manifest!;
        return ManifestJson.Write(sample with { Purpose = "Says \"topBar\": \"none\".", Chrome = sample.Chrome with { TopBar = topBar } });
    }
}
