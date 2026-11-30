using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace SlideWorks.WebApi.Data;

// The Postgres database of a scaled install (SLIDEWORKS_DB_CONNECTION). Owns Migrations/Postgres/. Times are timestamptz.
public class PostgresAppDbContext(DbContextOptions<PostgresAppDbContext> options) : AppDbContext(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    // Npgsql refuses to write a DateTimeOffset whose offset is not zero into timestamptz, so every value is written as
    // UTC. A column holds an instant, and reads, compares and orders by that instant, whatever offset the caller used.
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<DateTimeOffset>().HaveConversion<UtcDateTimeOffsetConverter>();
        configurationBuilder.Properties<DateTimeOffset?>().HaveConversion<UtcDateTimeOffsetConverter>();
    }

    protected override string BoolSql(bool value) => value ? "TRUE" : "FALSE";

    private sealed class UtcDateTimeOffsetConverter : ValueConverter<DateTimeOffset, DateTimeOffset>
    {
        public UtcDateTimeOffsetConverter()
            : base(value => value.ToUniversalTime(), value => value.ToUniversalTime())
        {
        }
    }
}
