using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace SlideWorks.WebApi.Data;

// The SQLite database of a single-container install (SLIDEWORKS_DB_PATH). Owns Migrations/.
public class SqliteAppDbContext(DbContextOptions<SqliteAppDbContext> options) : AppDbContext(options)
{
    // SQLite can't compare or ORDER BY a DateTimeOffset stored as TEXT, so every one is stored as a sortable integer.
    // Expiry checks and newest-first lists then run in SQL.
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<DateTimeOffset>().HaveConversion<DateTimeOffsetToBinaryConverter>();
        configurationBuilder.Properties<DateTimeOffset?>().HaveConversion<DateTimeOffsetToBinaryConverter>();
    }

    protected override string BoolSql(bool value) => value ? "1" : "0";

    // SQLite's own lower() folds ASCII letters only, so each connection gets one that folds them all, as Postgres does.
    protected override string FoldCaseSql => FoldCaseInterceptor.NAME;

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
        => optionsBuilder.AddInterceptors(FoldCaseInterceptor.Instance);

    // EF calls one or the other by how the connection was opened, so both are overridden.
#pragma warning disable AG0022
    private sealed class FoldCaseInterceptor : DbConnectionInterceptor
    {
        public const string NAME = "fold_case";

        public static readonly FoldCaseInterceptor Instance = new();

        public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData) => Register(connection);

        public override Task ConnectionOpenedAsync(DbConnection connection, ConnectionEndEventData eventData, CancellationToken cancellationToken = default)
        {
            Register(connection);
            return Task.CompletedTask;
        }

        private static void Register(DbConnection connection)
            => ((SqliteConnection)connection).CreateFunction(NAME, (string value) => value.ToLowerInvariant(), isDeterministic: true);
    }
#pragma warning restore AG0022
}
