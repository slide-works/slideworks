using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Tests.Support;

// A migrated, otherwise empty SQLite database, built once per test run and written out for each fixture, so a fixture costs
// a file, not every migration. The Postgres tier does the same with a template database (TestDb).
public static class SqliteTemplate
{
    private static readonly Lazy<byte[]> Migrated = new(Build);

    public static void WriteTo(string dbPath) => File.WriteAllBytes(dbPath, Migrated.Value);

    private static byte[] Build()
    {
        var path = TestAppFactory.NewDatabasePath();
        try
        {
            // Unpooled, so closing the last connection folds the write-ahead log into the file before it is read.
            var connectionString = new SqliteConnectionStringBuilder { DataSource = path, Pooling = false }.ConnectionString;
            using (var context = new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite(connectionString).Options))
            {
                context.Database.Migrate();
            }
            return File.ReadAllBytes(path);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(path);
        }
    }
}
