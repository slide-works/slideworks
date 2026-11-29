using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// Tells a SQLite key clash from every other write failure, so only a clash is turned into a 409 or a re-read.
internal static class UniqueViolation
{
    // SQLITE_CONSTRAINT_UNIQUE: the unique live-pair index.
    private const int SQLITE_CONSTRAINT_UNIQUE = 2067;

    // SQLITE_CONSTRAINT_PRIMARYKEY: the settings table's single Id = 1.
    private const int SQLITE_CONSTRAINT_PRIMARYKEY = 1555;

    public static bool OnUniqueIndex(DbUpdateException error)
        => error.InnerException is SqliteException { SqliteExtendedErrorCode: SQLITE_CONSTRAINT_UNIQUE };

    public static bool OnPrimaryKey(DbUpdateException error)
        => error.InnerException is SqliteException { SqliteExtendedErrorCode: SQLITE_CONSTRAINT_PRIMARYKEY };
}
