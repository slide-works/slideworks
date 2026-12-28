using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Quiz;

// Sw1882Quiz on a database with poll and Q&A rows in it, on the run's own database kind. No host starts. Polls, rounds and
// answers, and the slide, which has gained columns since, are written with SQL in their shape from before it; the other
// tables the migration leaves alone with the model.
[TestFixture]
public class QuizMigrationTests
{
    private const string DECK = "7Kq2xYp9LmQa";
    private const string FINAL = """{"options":["One","Two"],"counts":[1,0],"answered":1}""";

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
    public async Task Migration_WhenPollAndQaRowsExist_ShouldKeepThem()
    {
        await using var db = Context();
        var all = db.Database.GetMigrations().ToList();
        var added = all.Single(m => m.EndsWith("_Sw1882Quiz", StringComparison.Ordinal));
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(all[all.IndexOf(added) - 1]);
        var rows = new Seeded(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await SeedAsync(db, rows);

        await migrator.MigrateAsync();

        db.ChangeTracker.Clear();
        var polls = await db.Polls.AsNoTracking().ToListAsync();
        polls.Select(p => (p.Id, p.Kind, p.SlideId, p.LimitSeconds, p.Quiz)).ShouldBe(
            [(rows.Poll, PollKind.Slide, rows.Slide, 30, null), (rows.QaPoll, PollKind.Qa, null, null, null)], ignoreOrder: true);
        var rounds = await db.PollRounds.AsNoTracking().ToListAsync();
        rounds.Select(r => (r.Id, r.Kind, r.Number, Closed: r.ClosedAt != null, r.LimitMs)).ShouldBe(
            [(rows.Closed, PollKind.Slide, 1, true, null), (rows.Open, PollKind.Slide, 2, false, 30000), (rows.Qa, PollKind.Qa, 1, false, null)],
            ignoreOrder: true);
        rounds.ShouldAllBe(r => r.QuizRunId == null && r.Question == null && r.Correct == null && r.OpensAt == null);
        var final = rounds.Single(r => r.Id == rows.Closed).Final!;
        (final.Answered, final.Question).ShouldBe((1, null));
        final.Counts.ShouldBe([1, 0]);
        var answers = await db.PollAnswers.AsNoTracking().ToListAsync();
        answers.Select(a => (a.RoundId, a.GuestId, a.Revision, a.ElapsedMs)).ShouldBe(
            [(rows.Closed, "guest-1", 1, null), (rows.Qa, "guest-1", 1, null)], ignoreOrder: true);
        answers.ShouldAllBe(a => a.Picks.Single() == 0);
        (await db.PollOptions.AsNoTracking().SingleAsync()).Text.ShouldBe("Why small batches?");
        if (_postgres is null)
        {
            (await db.Database.SqlQueryRaw<string>("""SELECT "table" AS Value FROM pragma_foreign_key_check""").ToListAsync()).ShouldBeEmpty();
        }
    }

    // A slide poll with a closed and an open round, and the deck's Q&A poll with its open round and one option.
    private async Task SeedAsync(AppDbContext db, Seeded rows)
    {
        var at = TimeProvider.System.GetUtcNow();
        var owner = new User { Id = Guid.NewGuid(), Email = "sam@team.example", Name = "Sam Rivera", CreatedAt = at };
        var session = new AudienceSession { Id = Guid.NewGuid(), DeckId = DECK, StartedAt = at };
        db.AddRange(
            owner,
            new Deck { Id = DECK, Slug = "talk", Title = "Talk", PartsJson = "[]", OwnerId = owner.Id, Template = "talk", Palette = "cobalt", JoinCode = "ABC234", CreatedAt = at, UpdatedAt = at },
            session);
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Slides" ("Id", "DeckId", "Position", "Layout", "SlotsJson", "Steps", "Revision", "DeepDive") VALUES ({0}, {1}, 0, 'poll', {2}, 0, 0, FALSE)""",
            rows.Slide, DECK, """{"question":"Which?","options":["One","Two"]}""");

        // SQLite stores a time as the integer SqliteAppDbContext's converter makes.
        var time = _postgres is null ? new DateTimeOffsetToBinaryConverter().ConvertToProvider(at)! : at;
        var picks = new[] { 0 };
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Polls" ("Id", "Kind", "SlideId", "DeckId", "Pick", "Results", "Opens", "Privacy", "Answers", "LimitSeconds") VALUES ({0}, 'Slide', {1}, {2}, 'One', 'Live', 'OnArrival', 'Private', 'Choice', 30)""",
            rows.Poll, rows.Slide, DECK);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Polls" ("Id", "Kind", "DeckId", "Pick", "Results", "Opens", "Privacy", "Answers") VALUES ({0}, 'Qa', {1}, 'Any', 'Live', 'Manual', 'Private', 'Choice')""",
            rows.QaPoll, DECK);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "PollRounds" ("Id", "PollId", "Kind", "SlideId", "SessionId", "Number", "OpenedAt", "ClosedAt", "JoinedAtClose", "Final") VALUES ({0}, {1}, 'Slide', {2}, {3}, 1, {4}, {4}, 2, {5})""",
            rows.Closed, rows.Poll, rows.Slide, session.Id, time, FINAL);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "PollRounds" ("Id", "PollId", "Kind", "SlideId", "SessionId", "Number", "OpenedAt", "LimitMs", "ClosesAt") VALUES ({0}, {1}, 'Slide', {2}, {3}, 2, {4}, 30000, {4})""",
            rows.Open, rows.Poll, rows.Slide, session.Id, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "PollRounds" ("Id", "PollId", "Kind", "SessionId", "Number", "OpenedAt") VALUES ({0}, {1}, 'Qa', {2}, 1, {3})""",
            rows.Qa, rows.QaPoll, session.Id, time);
        foreach (var round in new[] { rows.Closed, rows.Qa })
        {
            await db.Database.ExecuteSqlRawAsync(
                """INSERT INTO "PollAnswers" ("RoundId", "GuestId", "Picks", "Revision", "UpdatedAt") VALUES ({0}, 'guest-1', {1}, 1, {2})""",
                round, picks, time);
        }
        db.PollOptions.Add(new PollOption { RoundId = rows.Qa, Position = 0, Text = "Why small batches?", CreatedAt = at });
        await db.SaveChangesAsync();
    }

    private AppDbContext Context() => _postgres is null
        ? new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite($"Data Source={_dbPath}").Options)
        : new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(_postgres).Options);

    // The ids of what is seeded.
    private sealed record Seeded(Guid Slide, Guid Poll, Guid QaPoll, Guid Closed, Guid Open, Guid Qa);
}
