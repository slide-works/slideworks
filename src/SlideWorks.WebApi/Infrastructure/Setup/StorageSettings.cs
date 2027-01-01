namespace SlideWorks.WebApi.Infrastructure.Setup;

// The settings that choose where data lives (C1). Read through IConfiguration when something is resolved, never in
// top-level Program statements: WebApplicationFactory appends test settings after those have run.
public static class StorageSettings
{
    // Npgsql connection string. Set: Postgres. Unset: SQLite at SLIDEWORKS_DB_PATH.
    public const string DB_CONNECTION = "SLIDEWORKS_DB_CONNECTION";

    public const string DB_PATH = "SLIDEWORKS_DB_PATH";

    public const string DEFAULT_DB_PATH = "/data/slide-works.db";

    // false skips MigrateAsync at startup.
    public const string DB_MIGRATE = "SLIDEWORKS_DB_MIGRATE";

    // StackExchange.Redis connection string, with an optional channelPrefix (default "slideworks").
    public const string REDIS_CONNECTION = "SLIDEWORKS_REDIS_CONNECTION";

    public static bool UsesPostgres(IConfiguration configuration) => IsSet(configuration, DB_CONNECTION);

    public static bool UsesRedis(IConfiguration configuration) => IsSet(configuration, REDIS_CONNECTION);

    // True unless SLIDEWORKS_DB_MIGRATE says false.
    public static bool MigratesAtStartup(IConfiguration configuration)
        => !bool.TryParse(configuration[DB_MIGRATE], out var migrate) || migrate;

    // The SQLite database's connection string, for a host that doesn't use Postgres.
    public static string SqliteConnectionString(IConfiguration configuration)
        => $"Data Source={configuration[DB_PATH] ?? DEFAULT_DB_PATH}";

    private static bool IsSet(IConfiguration configuration, string key) => !string.IsNullOrWhiteSpace(configuration[key]);
}
