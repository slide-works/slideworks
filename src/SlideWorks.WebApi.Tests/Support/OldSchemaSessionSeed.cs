using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Tests.Support;

// Writes a talk to a database that a test has migrated back to an older schema. It is SQL naming only columns the table has
// had from the start, because today's model also writes the columns added since.
public static class OldSchemaSessionSeed
{
    // An open session nobody has joined.
    public static async Task<Guid> InsertAsync(AppDbContext db, string deckId, DateTimeOffset startedAt)
    {
        var id = Guid.NewGuid();
        // SQLite stores a time as the integer SqliteAppDbContext's converter makes.
        var started = db.Database.IsSqlite() ? new DateTimeOffsetToBinaryConverter().ConvertToProvider(startedAt)! : startedAt;
        await db.Database.ExecuteSqlRawAsync(
            """INSERT INTO "AudienceSessions" ("Id", "DeckId", "StartedAt", "PeakJoined") VALUES ({0}, {1}, {2}, 0)""", id, deckId, started);
        return id;
    }
}
