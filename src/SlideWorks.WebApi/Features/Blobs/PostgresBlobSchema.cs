using Npgsql;

namespace SlideWorks.WebApi.Features.Blobs;

// The blob table (C3). It lives outside EF migrations because SLIDEWORKS_BLOB_DB_CONNECTION may name a database of its
// own, which migrations never reach. BlobStoreStartup applies it once per start.
public static class PostgresBlobSchema
{
    public const string TABLE = "slideworks_blob";

    private const string LOCK_NAME = "slideworks_blob_schema";

    private const string CREATE_SQL = $"""
        CREATE TABLE IF NOT EXISTS {TABLE} (
            key          text PRIMARY KEY,
            content_type text NOT NULL,
            bytes        bytea NOT NULL,
            size_bytes   bigint NOT NULL,
            created_at   timestamptz NOT NULL
        )
        """;

    // Two instances starting together both run CREATE TABLE IF NOT EXISTS, and Postgres can fail the loser with a clash on
    // its catalog (pg_type). A transaction-scoped advisory lock lets one create the table and the other find it.
    public static async Task ApplyAsync(NpgsqlDataSource dataSource, CancellationToken cancellationToken)
    {
        await using var connection = await dataSource.OpenConnectionAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        await using (var lockCommand = new NpgsqlCommand("SELECT pg_advisory_xact_lock(hashtext(@name))", connection, transaction))
        {
            lockCommand.Parameters.AddWithValue("name", LOCK_NAME);
            await lockCommand.ExecuteNonQueryAsync(cancellationToken);
        }

        await using (var createCommand = new NpgsqlCommand(CREATE_SQL, connection, transaction))
        {
            await createCommand.ExecuteNonQueryAsync(cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
    }
}
