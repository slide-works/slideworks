using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// Sw619QuickPolls on a database with poll and Q&A rows in it, on the run's own database kind. No host starts. The tables the
// migration leaves alone are written with the model, except the talk; it, polls, rounds and answers with SQL, in their shape
// from before it.
[TestFixture]
public class QuickPollMigrationTests
{
    private const string DECK = "7Kq2xYp9LmQa";
    private const string FINAL = """{"options":["One","Two"],"counts":[1,0],"answered":1}""";

    private const string QUIZ = """{"scoring":"speed"}""";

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
    public async Task Migrate_WhenPollsHaveRoundsAndAnswers_ShouldKeepEveryRow()
    {
        await using var db = Context();
        var all = db.Database.GetMigrations().ToList();
        var added = all.Single(m => m.EndsWith("_Sw619QuickPolls", StringComparison.Ordinal));
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(all[all.IndexOf(added) - 1]);
        var rows = new Seeded(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await SeedAsync(db, rows);

        await migrator.MigrateAsync();

        db.ChangeTracker.Clear();
        var polls = await db.Polls.AsNoTracking().ToListAsync();
        polls.Select(p => (p.Id, p.Kind, p.SlideId, p.LimitSeconds, p.Quiz)).ShouldBe(
            [(rows.Poll, PollKind.Slide, rows.Slide, 30, null), (rows.QaPoll, PollKind.Qa, null, null, null), (rows.QuizPoll, PollKind.Slide, rows.QuizSlide, null, QUIZ)], ignoreOrder: true);
        var rounds = await db.PollRounds.AsNoTracking().ToListAsync();
        rounds.Select(r => (r.Id, r.Kind, r.Number, Closed: r.ClosedAt != null, r.LimitMs)).ShouldBe(
            [(rows.Closed, PollKind.Slide, 1, true, null), (rows.Open, PollKind.Slide, 2, false, 30000), (rows.Qa, PollKind.Qa, 1, false, null),
                (rows.QuizRound, PollKind.Quiz, 1, true, null)],
            ignoreOrder: true);
        var quiz = rounds.Single(r => r.Id == rows.QuizRound);
        (quiz.SlideId, quiz.QuizRunId, quiz.Question, quiz.Correct).ShouldBe((rows.QuizSlide, rows.QuizRun, 2, 1));
        var final = rounds.Single(r => r.Id == rows.Closed).Final!;
        (final.Answered, final.Question).ShouldBe((1, null));
        final.Counts.ShouldBe([1, 0]);
        var answers = await db.PollAnswers.AsNoTracking().ToListAsync();
        answers.Select(a => (a.RoundId, a.GuestId, a.Revision)).ShouldBe(
            [(rows.Closed, "guest-1", 1), (rows.Qa, "guest-1", 1)], ignoreOrder: true);
        answers.ShouldAllBe(a => a.Picks.Single() == 0);
        (await db.PollOptions.AsNoTracking().SingleAsync()).Text.ShouldBe("Why small batches?");
        if (_postgres is null)
        {
            (await db.Database.SqlQueryRaw<string>("""SELECT "table" AS Value FROM pragma_foreign_key_check""").ToListAsync()).ShouldBeEmpty();
        }
    }

    // A slide poll with a closed and an open round, the deck's Q&A poll with its open round and one option, and a quiz
    // slide with a run and one closed round of it.
    private async Task SeedAsync(AppDbContext db, Seeded rows)
    {
        var at = TimeProvider.System.GetUtcNow();
        var owner = new User { Id = Guid.NewGuid(), Email = "sam@team.example", Name = "Sam Rivera", CreatedAt = at };
        db.AddRange(
            owner,
            new Deck { Id = DECK, Slug = "talk", Title = "Talk", PartsJson = "[]", OwnerId = owner.Id, Template = "talk", Palette = "cobalt", JoinCode = "ABC234", CreatedAt = at, UpdatedAt = at },
            new Slide { Id = rows.Slide, DeckId = DECK, Layout = "poll", SlotsJson = """{"question":"Which?","options":["One","Two"]}""" },
            new Slide { Id = rows.QuizSlide, DeckId = DECK, Position = 1, Layout = "quiz", SlotsJson = "{}" });
        await db.SaveChangesAsync();
        var session = await OldSchemaSessionSeed.InsertAsync(db, DECK, at);
        db.Add(new QuizRun { Id = rows.QuizRun, SlideId = rows.QuizSlide, SessionId = session, Number = 1, Scoring = QuizScoringMode.Speed, StartedAt = at });
        await db.SaveChangesAsync();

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
            rows.Closed, rows.Poll, rows.Slide, session, time, FINAL);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "PollRounds" ("Id", "PollId", "Kind", "SlideId", "SessionId", "Number", "OpenedAt", "LimitMs", "ClosesAt") VALUES ({0}, {1}, 'Slide', {2}, {3}, 2, {4}, 30000, {4})""",
            rows.Open, rows.Poll, rows.Slide, session, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "PollRounds" ("Id", "PollId", "Kind", "SessionId", "Number", "OpenedAt") VALUES ({0}, {1}, 'Qa', {2}, 1, {3})""",
            rows.Qa, rows.QaPoll, session, time);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "Polls" ("Id", "Kind", "SlideId", "DeckId", "Pick", "Results", "Opens", "Privacy", "Answers", "Quiz") VALUES ({0}, 'Slide', {1}, {2}, 'One', 'Live', 'Manual', 'Private', 'Choice', {3})""",
            rows.QuizPoll, rows.QuizSlide, DECK, QUIZ);
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "PollRounds" ("Id", "PollId", "Kind", "SlideId", "SessionId", "Number", "OpenedAt", "ClosedAt", "QuizRunId", "Question", "Correct") VALUES ({0}, {1}, 'Quiz', {2}, {3}, 1, {4}, {4}, {5}, 2, 1)""",
            rows.QuizRound, rows.QuizPoll, rows.QuizSlide, session, time, rows.QuizRun);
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
    private sealed record Seeded(Guid Slide, Guid Poll, Guid QaPoll, Guid Closed, Guid Open, Guid Qa,
        Guid QuizSlide, Guid QuizRun, Guid QuizPoll, Guid QuizRound);
}
