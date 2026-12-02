using Npgsql;
using Testcontainers.PostgreSql;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// The Postgres server every test host shares. SLIDEWORKS_TEST_POSTGRES (a connection string to a long-lived server) wins;
// otherwise one postgres:18 container is started and reused across runs, so a fixture costs a database, not a server.
public static class PostgresServer
{
    public const string SETTING = "SLIDEWORKS_TEST_POSTGRES";

    private static readonly Lazy<string> Admin = new(() => Task.Run(StartAsync).GetAwaiter().GetResult());

    // A connection string to the server's maintenance database, unpooled.
    public static string AdminConnectionString => Admin.Value;

    private static async Task<string> StartAsync()
    {
        var configured = Environment.GetEnvironmentVariable(SETTING);
        string connectionString;
        if (!string.IsNullOrWhiteSpace(configured))
        {
            connectionString = configured;
        }
        else
        {
            var container = new PostgreSqlBuilder("postgres:18")
                // Every host keeps a pool, and test classes run in parallel.
                .WithCommand("-c", "max_connections=1000")
                .WithReuse(true)
                .WithLabel("slideworks-tests", "postgres-18")
                .Build();
            await container.StartAsync();
            connectionString = container.GetConnectionString();
        }
        return new NpgsqlConnectionStringBuilder(connectionString) { Database = "postgres", Pooling = false, Timezone = "UTC" }.ConnectionString;
    }
}
