using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Infrastructure.Database;

// A named write lock that holds the same way on both providers (C6). Lock names are "<area>:<id>", such as
// "share-limit:<sharer id>" or "poll:<deck id>"; the list is in the Feature's contract C6.
public static class DbWrites
{
    // Call inside an open transaction, before the reads the invariant depends on. Postgres: a transaction-scoped advisory
    // lock on the name's hash, released at commit or rollback, so another transaction taking the same name waits. SQLite:
    // nothing, because BEGIN IMMEDIATE already serialises every writer. Outside a transaction the Postgres lock would be
    // released as soon as it was taken, so both providers refuse that.
    public static async Task LockAsync(this AppDbContext db, string name, CancellationToken ct = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        if (db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException($"LockAsync('{name}') needs an open transaction: the lock lasts until it ends.");
        }

        if (db.Database.IsNpgsql())
        {
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock(hashtext({name}))", ct);
        }
    }

    // The "deck:<id>" locks of several decks, in the one order every writer of more than one takes them. Sorted here and
    // never by the database, whose collation orders mixed-case ids differently.
    public static async Task LockDecksAsync(this AppDbContext db, IEnumerable<string> deckIds, CancellationToken ct = default)
    {
        foreach (var id in deckIds.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal))
        {
            await db.LockAsync($"deck:{id}", ct);
        }
    }
}
