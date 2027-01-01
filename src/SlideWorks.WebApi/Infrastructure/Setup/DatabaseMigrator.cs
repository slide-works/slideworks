using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;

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
            // EF turns WAL on only when it creates the file, and a restored database is a VACUUM INTO copy, which is not in WAL:
            // there reads and writes block each other, and a backup holds up every write while it copies.
            await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode = WAL", cancellationToken);
            return;
        }

        // EF reuses a connection that is already open, so the lock and the migration share one session.
        await db.Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_lock({0})", [LOCK_KEY], cancellationToken);
            try
            {
                await db.Database.MigrateAsync(cancellationToken);
            }
            finally
            {
                // Explicit, because a pooled connection that is only closed may keep its session (No Reset On Close) and the lock with it.
                await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_unlock({0})", [LOCK_KEY], CancellationToken.None);
                logger.LogDebug("Released the migration lock");
            }
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }

    // The startup load of the hosted models (SW-1261 C3) is mandatory: a failure stops startup. The one exception is a server told
    // not to migrate on a database whose schema is behind, which may lack the table: it skips the load, and the first health poll's
    // reload fills the list.
    public async Task LoadHostedModelsAsync(IServiceProvider services, IConfiguration configuration)
    {
        if (!StorageSettings.MigratesAtStartup(configuration))
        {
            using var scope = services.CreateScope();
            if ((await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.GetPendingMigrationsAsync()).Any())
            {
                logger.LogWarning("Migrations are off and the database schema is behind; skipping the startup load of the OpenRouter models, the first health poll's reload fills the list");
                return;
            }
        }
        await services.GetRequiredService<TranslationModels>().ReloadAsync(CancellationToken.None);
    }
}
