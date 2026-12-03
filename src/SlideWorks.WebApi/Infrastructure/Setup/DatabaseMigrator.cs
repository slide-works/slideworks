using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// Applies the pending migrations at startup. On Postgres, instances starting together take turns: each holds a session-level
// advisory lock for the whole of MigrateAsync. EF's own history table lock is not enough once more than one migration is
// pending: every migration commits in its own transaction, and a transaction-scoped table lock lapses at each commit, so a
// second pod that already decided what is pending replays a migration the first has just applied (42P07, relation already
// exists). The advisory lock is held on one connection until MigrateAsync is done, so the second pod then finds nothing pending.
// SQLite is one instance on one file and takes no lock.
[RegisterSingleton]
public sealed class DatabaseMigrator(ILogger<DatabaseMigrator> logger)
{
    // An arbitrary fixed number every SlideWorks instance agrees on (the bytes of "SLIDEWKS" as a long); it only has to
    // differ from any other advisory lock taken on this database.
    public const long LOCK_KEY = 0x534C49444557_4B53;

    public async Task MigrateAsync(AppDbContext db, CancellationToken cancellationToken = default)
    {
        if (!db.Database.IsNpgsql())
        {
            await db.Database.MigrateAsync(cancellationToken);
            return;
        }

        // EF reuses a connection that is already open, so the lock and the migration share one session.
        await db.Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_lock({0})", [LOCK_KEY], cancellationToken);
            logger.LogDebug("Holding the migration lock");
            await db.Database.MigrateAsync(cancellationToken);
        }
        finally
        {
            // Closing the connection also releases the lock, should the unlock itself fail.
            await db.Database.CloseConnectionAsync();
        }
    }
}
