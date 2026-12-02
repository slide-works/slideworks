using SlideWorks.WebApi.Tests.Support.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine.Data;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Data;

// The translation engine's tables (SW-943 K8). These tests write rows straight through AppDbContext from the factory's
// scope. That is a deliberate exception to "seed only through public routes", like Support/TranslationRowSeed.cs: they test
// the tables' own index, checks and keys, which no route can reach past the server's own refusals; they don't seed data
// for other tests. Each test uses its own language pair, since the fixture shares one database.
[TestFixture]
public class TranslationEngineTablesTests : ApiTestFixture
{
    [Test]
    public async Task Migration_WhenApplied_ShouldCreateLivePairUniqueIndex()
    {
        var index = await ScalarAsync(TestDb.IsPostgres
            ? "SELECT indexdef AS \"Value\" FROM pg_indexes WHERE indexname = 'IX_TranslationPairOverrides_Pair_Live'"
            : "SELECT sql AS Value FROM sqlite_master WHERE type = 'index' AND name = 'IX_TranslationPairOverrides_Pair_Live'");
        index.ShouldNotBeNull();
        index.ShouldContain("UNIQUE");
        index.ShouldContain("\"RemovedAt\" IS NULL");

        await AddAsync(Override("en", "th"));
        await Should.ThrowAsync<DbUpdateException>(() => AddAsync(Override("en", "th")));

        await AddAsync(Override("de", "ja", removedAt: Clock.GetUtcNow()));
        await AddAsync(Override("de", "ja", removedAt: Clock.GetUtcNow()));
        await AddAsync(Override("de", "ja"));

        var rows = await QueryAsync(db => db.TranslationPairOverrides.Where(p => p.LangA == "de" && p.LangB == "ja").ToListAsync());
        rows.Count.ShouldBe(3);
        rows.Count(p => p.RemovedAt == null).ShouldBe(1);
    }

    [Test]
    public async Task TranslationPairOverrides_WhenLangANotBeforeLangB_ShouldBeRefused()
    {
        await Should.ThrowAsync<DbUpdateException>(() => AddAsync(Override("zh", "fr")));
        await Should.ThrowAsync<DbUpdateException>(() => AddAsync(Override("ko", "ko")));

        (await QueryAsync(db => db.TranslationPairOverrides.CountAsync(p => p.LangA == "zh" || p.LangA == "ko"))).ShouldBe(0);
    }

    [Test]
    public async Task TranslationPairOverrides_WhenChangedByUnknownUser_ShouldBeRefused()
    {
        var row = Override("es", "pt");
        row.ChangedByUserId = Guid.NewGuid();

        await Should.ThrowAsync<DbUpdateException>(() => AddAsync(row));
    }

    [Test]
    public async Task TranslationEngineSettings_WhenIdIsNotOne_ShouldBeRefused()
    {
        await Should.ThrowAsync<DbUpdateException>(() => AddAsync(new TranslationEngineSettingsRow { Id = 2, DefaultModelId = "hy-mt2", ChangedAt = Clock.GetUtcNow() }));
        await AddAsync(new TranslationEngineSettingsRow { DefaultModelId = "hy-mt2", ChangedAt = Clock.GetUtcNow() });
        await Should.ThrowAsync<DbUpdateException>(() => AddAsync(new TranslationEngineSettingsRow { DefaultModelId = "translate-gemma", ChangedAt = Clock.GetUtcNow() }));

        var rows = await QueryAsync(db => db.TranslationEngineSettings.ToListAsync());
        rows.Count.ShouldBe(1);
        rows[0].Id.ShouldBe(1);
        rows[0].DefaultModelId.ShouldBe("hy-mt2");
        rows[0].ChangedByUserId.ShouldBeNull();
    }

    private TranslationPairOverrideRow Override(string langA, string langB, DateTimeOffset? removedAt = null)
    {
        var now = Clock.GetUtcNow();
        return new TranslationPairOverrideRow
        {
            Id = Guid.NewGuid(), LangA = langA, LangB = langB, ModelId = "hy-mt2", CreatedAt = now, ChangedAt = now, RemovedAt = removedAt,
        };
    }

    // Each write in its own scope, so a refused row isn't left tracked for the next one.
    private async Task AddAsync<TRow>(TRow row) where TRow : class
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Set<TRow>().Add(row);
        await db.SaveChangesAsync();
    }

    private async Task<T> QueryAsync<T>(Func<AppDbContext, Task<T>> query)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await query(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private async Task<string?> ScalarAsync(string sql)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Database.SqlQueryRaw<string>(sql).SingleOrDefaultAsync();
    }
}
