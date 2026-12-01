using Npgsql;
using NpgsqlTypes;

namespace SlideWorks.WebApi.Features.Blobs;

// Blobs as rows of slideworks_blob (PostgresBlobSchema) in the database SLIDEWORKS_BLOB_DB_CONNECTION names, which may be
// the app's own database or another. Owns its NpgsqlDataSource, never the app's AppDbContext. A put copies the content to
// a temporary file first, so a stream that fails never reaches the table, then writes it with one upsert. A get buffers
// the row's bytes into a MemoryStream (seekable, with a Length; images are at most 10 MB) and gives the connection back at
// once. OpenAtAsync streams the rest from the server (substring), so the bytes are never held whole here.
public sealed class PostgresBlobStore(NpgsqlDataSource dataSource) : IBlobStore, IAsyncDisposable
{
    private const int BUFFER_SIZE = 81920;

    private const string PUT_SQL = $"""
        INSERT INTO {PostgresBlobSchema.TABLE} (key, content_type, bytes, size_bytes, created_at)
        VALUES (@key, @contentType, @bytes, @size, now())
        ON CONFLICT (key) DO UPDATE
            SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, size_bytes = EXCLUDED.size_bytes
        """;

    public async Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        BlobKey.Check(key);

        var temp = Path.Combine(Path.GetTempPath(), $"slideworks-blob-{Guid.NewGuid():N}{BlobKey.TEMP_SUFFIX}");
        await using var file = new FileStream(temp, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, BUFFER_SIZE, FileOptions.Asynchronous | FileOptions.DeleteOnClose);
        await content.CopyToAsync(file, BUFFER_SIZE, cancellationToken);
        var size = file.Length;
        file.Position = 0;

        await using var command = dataSource.CreateCommand(PUT_SQL);
        command.Parameters.AddWithValue("key", key);
        command.Parameters.AddWithValue("contentType", contentType);
        command.Parameters.Add(new NpgsqlParameter("bytes", NpgsqlDbType.Bytea) { Value = file });
        command.Parameters.AddWithValue("size", size);
        await command.ExecuteNonQueryAsync(cancellationToken);
        return size;
    }

    public async Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken)
    {
        BlobKey.Check(key);

        await using var command = dataSource.CreateCommand($"SELECT content_type, bytes FROM {PostgresBlobSchema.TABLE} WHERE key = @key");
        command.Parameters.AddWithValue("key", key);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
        {
            return null;
        }

        return new BlobContent(new MemoryStream(reader.GetFieldValue<byte[]>(1), writable: false), reader.GetString(0));
    }

    // The returned stream owns the connection, command and reader; disposing it gives the connection back to the pool.
    public async Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken)
    {
        BlobKey.Check(key);
        ArgumentOutOfRangeException.ThrowIfNegative(offset);

        var connection = await dataSource.OpenConnectionAsync(cancellationToken);
        NpgsqlCommand? command = null;
        NpgsqlDataReader? reader = null;
        try
        {
            // substring takes an int position. A bytea is at most 1 GB, so any offset from int.MaxValue - 1 up is past its
            // end and clamps to a position that is also past it: the empty remainder, never an overflow.
            command = new NpgsqlCommand($"SELECT substring(bytes from @position) FROM {PostgresBlobSchema.TABLE} WHERE key = @key", connection);
            command.Parameters.AddWithValue("key", key);
            command.Parameters.Add(new NpgsqlParameter("position", NpgsqlDbType.Integer) { Value = (int)(Math.Min(offset, int.MaxValue - 2L) + 1) });
            reader = await command.ExecuteReaderAsync(System.Data.CommandBehavior.SequentialAccess, cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
            {
                await DisposeAllAsync(reader, command, connection);
                return null;
            }

            return new PostgresBlobReadStream(reader.GetStream(0), reader, command, connection);
        }
        catch
        {
            await DisposeAllAsync(reader, command, connection);
            throw;
        }
    }

    public async Task<bool> ExistsAsync(string key, CancellationToken cancellationToken)
    {
        BlobKey.Check(key);

        await using var command = dataSource.CreateCommand($"SELECT EXISTS (SELECT 1 FROM {PostgresBlobSchema.TABLE} WHERE key = @key)");
        command.Parameters.AddWithValue("key", key);
        return (bool)(await command.ExecuteScalarAsync(cancellationToken))!;
    }

    public async Task DeleteAsync(string key, CancellationToken cancellationToken)
    {
        BlobKey.Check(key);

        await using var command = dataSource.CreateCommand($"DELETE FROM {PostgresBlobSchema.TABLE} WHERE key = @key");
        command.Parameters.AddWithValue("key", key);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    public ValueTask DisposeAsync() => dataSource.DisposeAsync();

    private static async Task DisposeAllAsync(NpgsqlDataReader? reader, NpgsqlCommand? command, NpgsqlConnection connection)
    {
        if (reader is not null)
        {
            await reader.DisposeAsync();
        }

        if (command is not null)
        {
            await command.DisposeAsync();
        }

        await connection.DisposeAsync();
    }
}
