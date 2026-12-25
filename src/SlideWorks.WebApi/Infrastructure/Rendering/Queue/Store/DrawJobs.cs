using System.Text.Json;
using Npgsql;
using NpgsqlTypes;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Store;

// The drawing queue as the "DrawJobs" table of the app's Postgres database, which every node works from. Every operation
// is one statement, so there is nothing to lock across calls: a node holds a row by its lease id, and each write names it.
// Every time is the database's clock_timestamp(), because nodes' clocks differ. A statement that changes a row also
// notifies DrawSignals.CHANNEL with its id and lane, delivered when it commits.
public sealed class DrawJobs(IConfiguration configuration, DrawTimes times, DrawSignals signals) : IDrawJobs, IAsyncDisposable
{
    // Made on first use: with server previews off there may be no database to name, and nothing asks.
    private readonly Lazy<NpgsqlDataSource> _dataSource = new(() => NpgsqlDataSource.Create(configuration[StorageSettings.DB_CONNECTION]!));

    private const string NOTICE = $"""pg_notify('{DrawSignals.CHANNEL}', "Id"::text || ' ' || "Lane")""";

    // The count of waiting rows is read by the same statement that adds, but not locked: callers that add at the same
    // moment can each see room, so the lane may hold a few more than the limit. It only has to stop a pile-up.
    private const string ADD_SQL = $"""
        WITH added AS (
            INSERT INTO "DrawJobs" ("Lane", "WorkJson", "State", "CreatedAt", "WaitingSince", "Deadline", "Attempts", "HandedBack")
            SELECT @lane, @work, 'Waiting', moment.now, moment.now, moment.now + @deadline, 0, FALSE
            FROM (SELECT clock_timestamp() AS now) AS moment
            WHERE @lane <> 'Preview'
               OR (SELECT count(*) FROM "DrawJobs" WHERE "Lane" = @lane AND "State" = 'Waiting' AND "Deadline" > clock_timestamp()) < @waitingMax
            RETURNING "Id", "Lane"
        )
        SELECT "Id", {NOTICE} FROM added
        """;

    // A row past its deadline is neither claimed nor marked here. The two parts can't pick the same row: one takes rows
    // with no attempt left, the other rows with one.
    private const string CLAIM_SQL = $"""
        WITH spent AS (
            UPDATE "DrawJobs" SET "State" = 'Failed', "ErrorKind" = 'TimedOut', "Error" = @timedOut
            WHERE "Id" IN (
                SELECT "Id" FROM "DrawJobs"
                WHERE "Lane" = @lane AND "State" = 'Drawing' AND "LeaseUntil" < clock_timestamp() AND "Attempts" >= @attemptsMax
                  AND "Deadline" > clock_timestamp()
                FOR UPDATE SKIP LOCKED)
            RETURNING "Id", "Lane"
        ), oldest AS (
            SELECT "Id" FROM "DrawJobs"
            WHERE "Lane" = @lane AND "Deadline" > clock_timestamp()
              AND ("State" = 'Waiting' OR ("State" = 'Drawing' AND "LeaseUntil" < clock_timestamp() AND "Attempts" < @attemptsMax))
              AND (NOT @lastResort OR "WaitingSince" <= clock_timestamp() - @waited)
            ORDER BY "Id"
            LIMIT 1
            FOR UPDATE SKIP LOCKED
        ), claimed AS (
            UPDATE "DrawJobs" AS job
            SET "State" = 'Drawing', "LeaseId" = @leaseId, "LeaseUntil" = clock_timestamp() + @hold, "Attempts" = job."Attempts" + 1
            FROM oldest
            WHERE job."Id" = oldest."Id"
            RETURNING job."Id", job."Lane", job."WorkJson", job."HandedBack"
        ), told AS (
            SELECT count({NOTICE}) AS notices
            FROM (SELECT "Id", "Lane" FROM spent UNION ALL SELECT "Id", "Lane" FROM claimed) AS changed
        )
        SELECT claimed."Id", claimed."WorkJson", claimed."HandedBack" FROM told LEFT JOIN claimed ON TRUE
        """;

    private const string HELD = """ "Id" = @id AND "LeaseId" = @leaseId AND "State" = 'Drawing' """;

    // Marks a spent row whatever its deadline: ClaimAsync leaves one past it alone, and its waiter must still hear. The
    // second branch sees the table as it was before the first, so it is used only when nothing was marked.
    private const string READ_SQL = $"""
        WITH spent AS (
            UPDATE "DrawJobs" SET "State" = 'Failed', "ErrorKind" = 'TimedOut', "Error" = @timedOut
            WHERE "Id" = @id AND "State" = 'Drawing' AND "LeaseUntil" < clock_timestamp() AND "Attempts" >= @attemptsMax
            RETURNING "Id", "Lane", "State", "ResultKey", "ResultJson", "ErrorKind", "Error"
        ), told AS (
            SELECT count({NOTICE}) AS notices FROM spent
        )
        SELECT "State", "ResultKey", "ResultJson", "ErrorKind", "Error" FROM spent, told
        UNION ALL
        SELECT "State", "ResultKey", "ResultJson", "ErrorKind", "Error" FROM "DrawJobs"
        WHERE "Id" = @id AND NOT EXISTS (SELECT 1 FROM spent)
        """;

    public async Task<long> AddAsync(DrawWork work, TimeSpan deadline, CancellationToken ct)
    {
        await using var command = Command(ADD_SQL);
        command.Parameters.AddWithValue("lane", work.Lane.ToString());
        command.Parameters.AddWithValue("work", JsonSerializer.Serialize(work));
        command.Parameters.AddWithValue("deadline", NpgsqlDbType.Interval, deadline);
        command.Parameters.AddWithValue("waitingMax", DrawLimits.WAITING_MAX);
        return await command.ExecuteScalarAsync(ct) is long id ? id : throw new DrawBusyException();
    }

    public async Task<ClaimedJob?> ClaimAsync(DrawLane lane, bool lastResort, CancellationToken ct)
    {
        var leaseId = Guid.NewGuid();
        await using var command = Command(CLAIM_SQL);
        command.Parameters.AddWithValue("lane", lane.ToString());
        command.Parameters.AddWithValue("lastResort", lastResort);
        command.Parameters.AddWithValue("waited", NpgsqlDbType.Interval, times.LastResort);
        command.Parameters.AddWithValue("hold", NpgsqlDbType.Interval, times.Hold);
        command.Parameters.AddWithValue("leaseId", leaseId);
        AddSpentParameters(command);

        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct) || await reader.IsDBNullAsync(0, ct))
        {
            return null;
        }
        var work = JsonSerializer.Deserialize<DrawWork>(reader.GetString(1))!;
        return new ClaimedJob(reader.GetInt64(0), leaseId, work, reader.GetBoolean(2));
    }

    public Task<bool> RenewAsync(long id, Guid leaseId, CancellationToken ct) =>
        WriteHeldAsync("""
            "LeaseUntil" = clock_timestamp() + @hold
            """, id, leaseId, parameters => parameters.AddWithValue("hold", NpgsqlDbType.Interval, times.Hold), ct);

    public Task<bool> FinishAsync(long id, Guid leaseId, string? resultKey, string? resultJson, CancellationToken ct) =>
        WriteHeldAsync("""
            "State" = 'Done', "ResultKey" = @resultKey, "ResultJson" = @resultJson
            """, id, leaseId, parameters =>
        {
            parameters.AddWithValue("resultKey", NpgsqlDbType.Text, (object?)resultKey ?? DBNull.Value);
            parameters.AddWithValue("resultJson", NpgsqlDbType.Text, (object?)resultJson ?? DBNull.Value);
        }, ct);

    public Task<bool> FailAsync(long id, Guid leaseId, DrawErrorKind errorKind, string error, CancellationToken ct) =>
        WriteHeldAsync("""
            "State" = 'Failed', "ErrorKind" = @errorKind, "Error" = @error
            """, id, leaseId, parameters =>
        {
            parameters.AddWithValue("errorKind", errorKind.ToString());
            parameters.AddWithValue("error", error);
        }, ct);

    public Task<bool> HandBackAsync(long id, Guid leaseId, bool browserFailed, CancellationToken ct) =>
        WriteHeldAsync("""
            "State" = 'Waiting', "LeaseId" = NULL, "LeaseUntil" = NULL, "WaitingSince" = clock_timestamp(),
            "Attempts" = "Attempts" - 1, "HandedBack" = "HandedBack" OR @browserFailed
            """, id, leaseId, parameters => parameters.AddWithValue("browserFailed", browserFailed), ct);

    public Task CancelAsync(long id) => ChangeAsync("""
        UPDATE "DrawJobs" SET "State" = 'Cancelled' WHERE "Id" = @id AND "State" IN ('Waiting', 'Drawing')
        """, parameters => parameters.AddWithValue("id", id), CancellationToken.None);

    public async Task<DrawJobState> ReadAsync(long id, CancellationToken ct)
    {
        await using var command = Command(READ_SQL);
        command.Parameters.AddWithValue("id", id);
        AddSpentParameters(command);

        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            throw new InvalidOperationException($"No drawing {id}.");
        }
        return new DrawJobState(
            Enum.Parse<DrawState>(reader.GetString(0)),
            await TextAsync(reader, 1, ct),
            await TextAsync(reader, 2, ct),
            await TextAsync(reader, 3, ct) is { } kind ? Enum.Parse<DrawErrorKind>(kind) : null,
            await TextAsync(reader, 4, ct));
    }

    public Task RemoveAsync(long id) => ChangeAsync("""
        DELETE FROM "DrawJobs" WHERE "Id" = @id
        """, parameters => parameters.AddWithValue("id", id), CancellationToken.None);

    public Task WaitForChangeAsync(long? jobId, DrawLane? lane, TimeSpan atMost, CancellationToken ct) =>
        signals.WaitAsync(jobId, lane, atMost, ct);

    public ValueTask DisposeAsync() => _dataSource.IsValueCreated ? _dataSource.Value.DisposeAsync() : ValueTask.CompletedTask;

    private NpgsqlCommand Command(string sql) => _dataSource.Value.CreateCommand(sql);

    // False when the hold is lost: the row is someone else's, failed, cancelled or gone.
    private async Task<bool> WriteHeldAsync(string set, long id, Guid leaseId, Action<NpgsqlParameterCollection> bind, CancellationToken ct) =>
        await ChangeAsync($"""UPDATE "DrawJobs" SET {set} WHERE {HELD}""", parameters =>
        {
            parameters.AddWithValue("id", id);
            parameters.AddWithValue("leaseId", leaseId);
            bind(parameters);
        }, ct) > 0;

    // Runs one update or delete and notifies each row it changed. Returns how many it changed.
    private async Task<long> ChangeAsync(string change, Action<NpgsqlParameterCollection> bind, CancellationToken ct)
    {
        await using var command = Command($"""
            WITH changed AS ({change} RETURNING "Id", "Lane")
            SELECT count({NOTICE}) FROM changed
            """);
        bind(command.Parameters);
        return (long)(await command.ExecuteScalarAsync(ct))!;
    }

    private static void AddSpentParameters(NpgsqlCommand command)
    {
        command.Parameters.AddWithValue("timedOut", PlaywrightRenderEngine.TIMED_OUT);
        command.Parameters.AddWithValue("attemptsMax", DrawLimits.ATTEMPTS_MAX);
    }

    private static async Task<string?> TextAsync(NpgsqlDataReader reader, int column, CancellationToken ct) =>
        await reader.IsDBNullAsync(column, ct) ? null : reader.GetString(column);
}
