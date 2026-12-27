using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Previews.Data;

namespace SlideWorks.WebApi.Data;

// The Postgres database of a scaled install (SLIDEWORKS_DB_CONNECTION). Owns Migrations/Postgres/. Times are timestamptz.
public class PostgresAppDbContext(DbContextOptions<PostgresAppDbContext> options) : AppDbContext(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    // Server previews (they need Postgres, so SQLite has none of these tables). Only per-request services, and the hosted
    // ones through a scope of their own, use them.
    public DbSet<DrawJob> DrawJobs => Set<DrawJob>();

    public DbSet<Preview> Previews => Set<Preview>();

    public DbSet<PreviewSlide> PreviewSlides => Set<PreviewSlide>();

    public DbSet<PreviewFile> PreviewFiles => Set<PreviewFile>();

    public DbSet<PictureDraft> PictureDrafts => Set<PictureDraft>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<DrawJob>(job =>
        {
            job.Property(j => j.Lane).HasConversion<string>();
            job.Property(j => j.State).HasConversion<string>();
            job.Property(j => j.ErrorKind).HasConversion<string>();
            job.HasIndex(j => new { j.Lane, j.State, j.Id });
        });

        modelBuilder.Entity<Preview>(preview =>
        {
            preview.Property(p => p.State).HasConversion<string>();
            preview.HasOne<User>().WithMany().HasForeignKey(p => p.OwnerId).OnDelete(DeleteBehavior.Cascade);
            preview.HasIndex(p => new { p.OwnerId, p.Key }).IsUnique();
        });

        modelBuilder.Entity<PreviewSlide>(slide =>
        {
            slide.HasKey(s => new { s.PreviewId, s.Number });
            slide.Property(s => s.State).HasConversion<string>();
            slide.HasOne<Preview>().WithMany().HasForeignKey(s => s.PreviewId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<PreviewFile>(file =>
        {
            file.HasKey(f => new { f.PreviewId, f.Name });
            file.HasOne<Preview>().WithMany().HasForeignKey(f => f.PreviewId).OnDelete(DeleteBehavior.Cascade);
        });
    }

    // Npgsql refuses to write a DateTimeOffset whose offset is not zero into timestamptz, so every value is written as
    // UTC. A column holds an instant, and reads, compares and orders by that instant, whatever offset the caller used.
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<DateTimeOffset>().HaveConversion<UtcDateTimeOffsetConverter>();
        configurationBuilder.Properties<DateTimeOffset?>().HaveConversion<UtcDateTimeOffsetConverter>();
    }

    protected override string BoolSql(bool value) => value ? "TRUE" : "FALSE";

    protected override string FoldCaseSql => "lower";

    private sealed class UtcDateTimeOffsetConverter : ValueConverter<DateTimeOffset, DateTimeOffset>
    {
        public UtcDateTimeOffsetConverter()
            : base(value => value.ToUniversalTime(), value => value.ToUniversalTime())
        {
        }
    }
}
