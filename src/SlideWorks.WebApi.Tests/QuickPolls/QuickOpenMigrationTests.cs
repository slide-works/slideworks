using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SlideWorks.Core.OpenResponses;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// Sw619QuickOpen on a database with word-cloud and open-text rows in it, on the run's own database kind. No host starts.
// The tables the migration leaves alone are written with the model; the open responses and their rounds with SQL, in their shape
// from before it.
[TestFixture]
public class QuickOpenMigrationTests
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
    public async Task Migrate_WhenResponsesExist_ShouldKeepEveryEntry()
    {
        await using var db = Context();
        var all = db.Database.GetMigrations().ToList();
        var added = all.Single(m => m.EndsWith("_Sw619QuickOpen", StringComparison.Ordinal));
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(all[all.IndexOf(added) - 1]);
        var at = TimeProvider.System.GetUtcNow();
        var owner = new User { Id = Guid.NewGuid(), Email = "sam@team.example", Name = "Sam Rivera", CreatedAt = at };
        var session = new AudienceSession { Id = Guid.NewGuid(), DeckId = DECK, StartedAt = at };
        var cloudSlide = new Slide { Id = Guid.NewGuid(), DeckId = DECK, Layout = "word-cloud", SlotsJson = """{"question":"One word?"}""" };
        var textSlide = new Slide { Id = Guid.NewGuid(), DeckId = DECK, Position = 1, Layout = "open-text", SlotsJson = """{"question":"Why?"}""" };
        db.AddRange(
            owner,
            new Deck { Id = DECK, Slug = "talk", Title = "Talk", PartsJson = "[]", OwnerId = owner.Id, Template = "talk", Palette = "cobalt", JoinCode = "ABC234", CreatedAt = at, UpdatedAt = at },
            cloudSlide,
            textSlide,
            session);
        await db.SaveChangesAsync();
        var cloud = Guid.NewGuid();
        var text = Guid.NewGuid();
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "OpenResponses" ("Id", "DeckId", "SlideId", "Kind") VALUES ({0}, {1}, {2}, 'WordCloud')""", cloud, DECK, cloudSlide.Id);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "OpenResponses" ("Id", "DeckId", "SlideId", "Kind") VALUES ({0}, {1}, {2}, 'OpenText')""", text, DECK, textSlide.Id);
        var word = Guid.NewGuid();
        var answer = Guid.NewGuid();
        foreach (var (round, response) in new[] { (word, cloud), (answer, text) })
        {
            await db.Database.ExecuteSqlRawAsync(
                """INSERT INTO "OpenRounds" ("Id", "OpenResponseId", "SessionId", "Number", "Revision") VALUES ({0}, {1}, {2}, 1, 0)""", round, response, session.Id);
        }
        db.AddRange(
            new OpenEntry { Id = Guid.NewGuid(), RoundId = word, GuestId = "guest-1", Text = "Calm", TextKey = "calm", Arrival = 1, HiddenAt = at },
            new OpenEntry { Id = Guid.NewGuid(), RoundId = answer, GuestId = "guest-2", Text = "Small steps", TextKey = "small steps", Arrival = 1 });
        await db.SaveChangesAsync();

        await migrator.MigrateAsync();

        db.ChangeTracker.Clear();
        var responses = await db.OpenResponses.AsNoTracking().ToListAsync();
        responses.Select(r => (r.Id, r.DeckId, r.Kind, r.SlideId, r.QuickPollId)).ShouldBe(
            [(cloud, DECK, OpenResponseKind.WordCloud, (Guid?)cloudSlide.Id, (Guid?)null), (text, DECK, OpenResponseKind.OpenText, textSlide.Id, null)],
            ignoreOrder: true);
        (await db.OpenRounds.AsNoTracking().Select(r => r.Id).ToListAsync()).ShouldBe([word, answer], ignoreOrder: true);
        var entries = await db.OpenEntries.AsNoTracking().ToListAsync();
        entries.Select(e => (e.RoundId, e.GuestId, e.Text, Hidden: e.HiddenAt != null)).ShouldBe(
            [(word, "guest-1", "Calm", true), (answer, "guest-2", "Small steps", false)], ignoreOrder: true);
        if (_postgres is null)
        {
            (await db.Database.SqlQueryRaw<string>("""SELECT "table" AS Value FROM pragma_foreign_key_check""").ToListAsync()).ShouldBeEmpty();
        }
    }

    private AppDbContext Context() => _postgres is null
        ? new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite($"Data Source={_dbPath}").Options)
        : new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(_postgres).Options);
}
