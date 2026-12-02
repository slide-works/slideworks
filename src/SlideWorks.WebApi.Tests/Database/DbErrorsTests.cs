using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.LiveSpeech.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Database;

// Which write failure is a clash on which unique index or key, on both providers (C6). Each test builds its own database
// (an in-memory SQLite one, a cloned Postgres one), whatever tier the run is on.
[TestFixture]
[CancelAfter(120000)]
public class DbErrorsTests
{
    private const string JOIN_CODE_INDEX = "IX_Decks_JoinCode";
    private const string OTHER_INDEX = "IX_CaptionLines_RunId_Seq";
    private const string SPEECH_MODELS_KEY = "PK_SpeechModels";

    [Test]
    public async Task IsUniqueViolation_WhenSqliteRejectsJoinCode_ShouldBeTrue()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        await using var db = new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();

        var clash = await ClashAsync(db, SameJoinCode);

        db.IsUniqueViolation(clash, JOIN_CODE_INDEX).ShouldBeTrue();
        db.IsUniqueViolation(clash, OTHER_INDEX).ShouldBeFalse();
    }

    [Test]
    public async Task IsUniqueViolation_WhenPostgresRejectsJoinCode_ShouldBeTrue()
    {
        var database = TestDb.Clone();
        try
        {
            await using var db = new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(database).Options);

            var clash = await ClashAsync(db, SameJoinCode);

            db.IsUniqueViolation(clash, JOIN_CODE_INDEX).ShouldBeTrue();
            db.IsUniqueViolation(clash, OTHER_INDEX).ShouldBeFalse();
        }
        finally
        {
            TestDb.Drop(database);
        }
    }

    [Test]
    public async Task IsUniqueViolation_WhenPrimaryKeyIsViolated_ShouldBeTrue()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        await using var sqlite = new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite(connection).Options);
        await sqlite.Database.EnsureCreatedAsync();
        var database = TestDb.Clone();
        try
        {
            await using var postgres = new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(database).Options);

            var onSqlite = await ClashAsync(sqlite, SameSpeechModel);
            var onPostgres = await ClashAsync(postgres, SameSpeechModel);

            sqlite.IsUniqueViolation(onSqlite, SPEECH_MODELS_KEY).ShouldBeTrue();
            postgres.IsUniqueViolation(onPostgres, SPEECH_MODELS_KEY).ShouldBeTrue();
        }
        finally
        {
            TestDb.Drop(database);
        }
    }

    [Test]
    public async Task IsUniqueViolation_WhenTheNameIsNotInTheModel_ShouldThrow()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        await using var db = new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var clash = await ClashAsync(db, SameJoinCode);

        Should.Throw<ArgumentException>(() => db.IsUniqueViolation(clash, "IX_Decks_Nope")).Message.ShouldContain("IX_Decks_Nope");
    }

    private static async Task<DbUpdateException> ClashAsync(AppDbContext db, Func<AppDbContext, Task> write)
    {
        await write(db);
        return await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    // Two decks with one join code and different ids and slugs.
    private static async Task SameJoinCode(AppDbContext db)
    {
        var owner = new User { Id = Guid.NewGuid(), Email = $"{Guid.NewGuid():N}@team.example", Name = "Owner" };
        db.Users.Add(owner);
        await db.SaveChangesAsync();
        db.Decks.Add(NewDeck(owner.Id, "d1", "slug-1"));
        db.Decks.Add(NewDeck(owner.Id, "d2", "slug-2"));
    }

    private static async Task SameSpeechModel(AppDbContext db)
    {
        db.SpeechModels.Add(NewModel("m1"));
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        db.SpeechModels.Add(NewModel("m1"));
    }

    private static Deck NewDeck(Guid ownerId, string id, string slug) => new()
    {
        Id = id,
        Slug = slug,
        Title = "Deck",
        PartsJson = "[]",
        OwnerId = ownerId,
        Template = "plain",
        Palette = "ink",
        JoinCode = "ABC123",
    };

    private static SpeechModelRow NewModel(string id) => new()
    {
        Id = id,
        Purpose = "stt",
        Engine = "whisper",
        ModelType = "base",
        LanguagesJson = "[]",
        FilesJson = "[]",
    };
}
