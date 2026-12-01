using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// The test tiers (C7) and the databases they run on.
//
//   SQLite (default)               every host gets its own SQLite file, as before.
//   SLIDEWORKS_TEST_DB=postgres    every host gets its own Postgres database, cloned from a migrated template.
//   SLIDEWORKS_TEST_REDIS=on       on top of Postgres: every host also gets Redis (a fresh channel prefix) and a Postgres
//                                  blob database on its own database.
//
// A template database holds the schema once per set of migrations (slideworks_tpl_<hash of migration ids>); a host's
// database is CREATE DATABASE ... TEMPLATE that, so it costs milliseconds, not a migration. One advisory lock serialises
// building a template and every clone, across test processes sharing the server: a template cannot be copied while
// anyone is connected to it, and two builders must not race to build the same one.
public static class TestDb
{
    private const long LOCK_KEY = 0x536C6964655773;

    private static readonly ConcurrentDictionary<string, string> ClonesByPath = new();

    public static bool IsPostgres => Environment.GetEnvironmentVariable("SLIDEWORKS_TEST_DB") == "postgres";

    public static bool UsesRedis => Environment.GetEnvironmentVariable("SLIDEWORKS_TEST_REDIS") == "on";

    // The settings of the host whose SQLite file would be dbPath: none on the SQLite tier, else its own database (and
    // Redis). The same call for the same path returns the same database; Drop releases it.
    public static IReadOnlyDictionary<string, string?> SettingsFor(string dbPath)
    {
        if (!IsPostgres)
        {
            return UsesRedis
                ? throw new InvalidOperationException("SLIDEWORKS_TEST_REDIS=on needs SLIDEWORKS_TEST_DB=postgres: Redis without Postgres refuses to start.")
                : new Dictionary<string, string?>();
        }
        return SharedSettings(ClonesByPath.GetOrAdd(dbPath, _ => Clone()), UsesRedis);
    }

    // Settings of a host on the given Postgres database: with Redis (and the blob database on the same database) when asked.
    // more adds or overrides settings, such as SLIDEWORKS_DB_MIGRATE.
    public static IReadOnlyDictionary<string, string?> SharedSettings(string connectionString, bool redis, IReadOnlyDictionary<string, string?>? more = null)
    {
        var settings = new Dictionary<string, string?> { [StorageSettings.DB_CONNECTION] = connectionString };
        foreach (var (key, value) in more ?? new Dictionary<string, string?>())
        {
            settings[key] = value;
        }
        if (redis)
        {
            settings[StorageSettings.REDIS_CONNECTION] = RedisServer.ScenarioConnectionString();
            settings[BlobDatabaseSetting] = connectionString;
        }
        return settings;
    }

    // SLIDEWORKS_BLOB_DB_CONNECTION (C3), set by the Redis tier. The blob store that reads it is built in a later task.
    public const string BlobDatabaseSetting = "SLIDEWORKS_BLOB_DB_CONNECTION";

    // A new database with the schema applied, as a connection string.
    public static string Clone()
    {
        var name = $"slideworks_f_{Guid.NewGuid():N}";
        using var admin = OpenAdmin();
        Locked(admin, () =>
        {
            Execute(admin, $"CREATE DATABASE \"{name}\" TEMPLATE \"{EnsureTemplate(admin)}\"");
        });
        return ConnectionStringOf(name);
    }

    // A new database with nothing in it: the first start migrates it.
    public static string CreateEmpty()
    {
        var name = $"slideworks_e_{Guid.NewGuid():N}";
        using var admin = OpenAdmin();
        Execute(admin, $"CREATE DATABASE \"{name}\"");
        return ConnectionStringOf(name);
    }

    // The database dbPath's host used, and the file beside it. Safe to call for a path that never had one.
    public static void DropFor(string dbPath)
    {
        if (ClonesByPath.TryRemove(dbPath, out var connectionString))
        {
            Drop(connectionString);
        }
    }

    public static void Drop(string connectionString)
    {
        var builder = new NpgsqlConnectionStringBuilder(connectionString);
        using (var own = new NpgsqlConnection(connectionString))
        {
            NpgsqlConnection.ClearPool(own);
        }
        using var admin = OpenAdmin();
        Execute(admin, $"DROP DATABASE IF EXISTS \"{builder.Database}\" WITH (FORCE)");
    }

    private static string ConnectionStringOf(string database)
        => new NpgsqlConnectionStringBuilder(PostgresServer.AdminConnectionString) { Database = database, Pooling = true, MaxPoolSize = 10 }.ConnectionString;

    private static NpgsqlConnection OpenAdmin()
    {
        var connection = new NpgsqlConnection(PostgresServer.AdminConnectionString);
        connection.Open();
        return connection;
    }

    private static void Locked(NpgsqlConnection admin, Action action)
    {
        Execute(admin, $"SELECT pg_advisory_lock({LOCK_KEY})");
        try
        {
            action();
        }
        finally
        {
            Execute(admin, $"SELECT pg_advisory_unlock({LOCK_KEY})");
        }
    }

    // Under the lock. The name carries the hash of the migration ids, so a new migration means a new template.
    private static string EnsureTemplate(NpgsqlConnection admin)
    {
        var builder = new NpgsqlConnectionStringBuilder(PostgresServer.AdminConnectionString);
        var options = new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(builder.ConnectionString).Options;
        string[] migrations;
        using (var context = new PostgresAppDbContext(options))
        {
            migrations = [.. context.Database.GetMigrations()];
        }
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('|', migrations)))).Substring(0, 12);
        var template = $"slideworks_tpl_{hash}";
        if (Scalar(admin, $"SELECT count(*) FROM pg_database WHERE datname = '{template}'") != 0)
        {
            return template;
        }
        // Built under another name and renamed when complete, so a crashed build never leaves a half-migrated template.
        var building = $"slideworks_build_{Guid.NewGuid():N}";
        Execute(admin, $"CREATE DATABASE \"{building}\"");
        var buildString = ConnectionStringOf(building);
        using (var context = new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(buildString).Options))
        {
            context.Database.Migrate();
        }
        using (var own = new NpgsqlConnection(buildString))
        {
            NpgsqlConnection.ClearPool(own);
        }
        Execute(admin, $"ALTER DATABASE \"{building}\" RENAME TO \"{template}\"");
        return template;
    }

    private static void Execute(NpgsqlConnection connection, string sql)
    {
        using var command = new NpgsqlCommand(sql, connection) { CommandTimeout = 300 };
        command.ExecuteNonQuery();
    }

    private static long Scalar(NpgsqlConnection connection, string sql)
    {
        using var command = new NpgsqlCommand(sql, connection);
        return (long)command.ExecuteScalar()!;
    }
}
