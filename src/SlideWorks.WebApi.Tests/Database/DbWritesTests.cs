using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Database;

// The write lock on both providers (C6). The Postgres tests make their own database, whatever tier the run is on.
[TestFixture]
[CancelAfter(120000)]
public class DbWritesTests
{
    private const string LOCK_NOT_AVAILABLE = "55P03";

    [Test]
    public async Task LockAsync_WhenSqlite_ShouldNotIssueSql()
    {
        var commands = new CommandCounter();
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        await using var db = new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite(connection).AddInterceptors(commands).Options);
        await db.Database.EnsureCreatedAsync();
        await using var transaction = await db.Database.BeginTransactionAsync();
        commands.Count = 0;

        await db.LockAsync("deck:d1");

        commands.Count.ShouldBe(0);
    }

    [Test]
    public async Task LockAsync_WhenNoTransactionIsOpen_ShouldRefuse()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        await using var db = new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite(connection).Options);

        var refusal = await Should.ThrowAsync<InvalidOperationException>(() => db.LockAsync("deck:d1"));

        refusal.Message.ShouldContain("needs an open transaction");
    }

    // The second transaction asks for the same name while the first holds it and is told the lock is not available within
    // its lock_timeout; another name is free at once, and the same name is free once the first has committed.
    [Test]
    public async Task LockAsync_WhenTwoPostgresTransactionsTakeOneName_ShouldSerialise()
    {
        var database = TestDb.Clone();
        try
        {
            var options = new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(database).Options;
            await using var first = new PostgresAppDbContext(options);
            await using var second = new PostgresAppDbContext(options);
            await using var firstTransaction = await first.Database.BeginTransactionAsync();
            await using var secondTransaction = await second.Database.BeginTransactionAsync();
            await second.Database.ExecuteSqlRawAsync("SET LOCAL lock_timeout = '300ms'");
            await first.LockAsync("poll:d1");

            var blocked = await Should.ThrowAsync<DbException>(() => second.LockAsync("poll:d1"));
            blocked.SqlState.ShouldBe(LOCK_NOT_AVAILABLE);
            await using var third = new PostgresAppDbContext(options);
            await using var thirdTransaction = await third.Database.BeginTransactionAsync();
            await Should.NotThrowAsync(() => third.LockAsync("poll:d2"));

            await firstTransaction.CommitAsync();
            await using var fourth = new PostgresAppDbContext(options);
            await using var fourthTransaction = await fourth.Database.BeginTransactionAsync();
            await Should.NotThrowAsync(() => fourth.LockAsync("poll:d1"));
        }
        finally
        {
            TestDb.Drop(database);
        }
    }

    private sealed class CommandCounter : DbCommandInterceptor
    {
        public int Count { get; set; }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Count++;
            return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
        }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            Count++;
            return base.NonQueryExecutingAsync(command, eventData, result, cancellationToken);
        }

        public override ValueTask<InterceptionResult<object>> ScalarExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<object> result, CancellationToken cancellationToken = default)
        {
            Count++;
            return base.ScalarExecutingAsync(command, eventData, result, cancellationToken);
        }
    }
}
