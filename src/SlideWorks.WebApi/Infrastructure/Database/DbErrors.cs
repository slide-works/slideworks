using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Infrastructure.Database;

// Tells a unique-key clash on one named index or key from every other write failure, on both providers (C6), so only that
// clash is turned into a 409, a re-read or a "stale" answer.
public static class DbErrors
{
    // SQLITE_CONSTRAINT_UNIQUE and SQLITE_CONSTRAINT_PRIMARYKEY (extended codes of SQLITE_CONSTRAINT, 19).
    private const int SQLITE_CONSTRAINT = 19;
    private const int SQLITE_CONSTRAINT_UNIQUE = 2067;
    private const int SQLITE_CONSTRAINT_PRIMARYKEY = 1555;

    // SQLSTATE unique_violation.
    private const string UNIQUE_VIOLATION = "23505";

    // indexOrKeyName is the index's or key's database name ("IX_Decks_JoinCode", "PK_SpeechModels"), looked up in the
    // model: a name the model does not have is a mistake and throws. SQLite names the failing columns ("Decks.JoinCode"),
    // Postgres names the constraint, so each is matched to what the provider reports.
    public static bool IsUniqueViolation(this AppDbContext db, DbUpdateException exception, string indexOrKeyName)
    {
        var (table, columns) = Resolve(db, indexOrKeyName);
        return exception.InnerException switch
        {
            SqliteException sqlite => IsSqliteClash(sqlite, table, columns),
            DbException { SqlState: UNIQUE_VIOLATION } postgres => postgres.Message.Contains($"\"{indexOrKeyName}\"", StringComparison.Ordinal),
            _ => false,
        };
    }

    private static bool IsSqliteClash(SqliteException error, string table, IReadOnlyList<string> columns)
        => error.SqliteErrorCode == SQLITE_CONSTRAINT
           && error.SqliteExtendedErrorCode is SQLITE_CONSTRAINT_UNIQUE or SQLITE_CONSTRAINT_PRIMARYKEY
           && SqliteColumns(error.Message).Order(StringComparer.Ordinal).SequenceEqual(columns.Select(column => $"{table}.{column}").Order(StringComparer.Ordinal));

    // "SQLite Error 19: 'UNIQUE constraint failed: Decks.JoinCode, Decks.Id'." gives ["Decks.JoinCode", "Decks.Id"].
    private static IEnumerable<string> SqliteColumns(string message)
    {
        const string MARKER = "constraint failed: ";
        var start = message.IndexOf(MARKER, StringComparison.Ordinal);
        if (start < 0)
        {
            return [];
        }

        var list = message[(start + MARKER.Length)..].TrimEnd('.', '\'', ' ');
        return list.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
    }

    private static (string Table, IReadOnlyList<string> Columns) Resolve(AppDbContext db, string name)
    {
        var found = db.Model.GetEntityTypes()
            .Where(entity => entity.GetTableName() is not null)
            .SelectMany(entity =>
            {
                var table = entity.GetTableName()!;
                var store = StoreObjectIdentifier.Table(table, entity.GetSchema());
                var indexes = entity.GetDeclaredIndexes().Where(i => i.IsUnique && i.GetDatabaseName(store) == name)
                    .Select(i => (Table: table, Columns: ColumnsOf(i.Properties, store)));
                var keys = entity.GetDeclaredKeys().Where(k => k.GetName() == name)
                    .Select(k => (Table: table, Columns: ColumnsOf(k.Properties, store)));
                return indexes.Concat(keys);
            })
            .FirstOrDefault();
        return found.Table is null
            ? throw new ArgumentException($"The model has no unique index or key named '{name}'.", nameof(name))
            : (found.Table, found.Columns);
    }

    private static List<string> ColumnsOf(IReadOnlyList<IProperty> properties, StoreObjectIdentifier store)
        => [.. properties.Select(property => property.GetColumnName(store)!)];
}
