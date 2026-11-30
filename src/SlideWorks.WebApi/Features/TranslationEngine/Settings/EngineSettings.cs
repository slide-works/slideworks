using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Features.TranslationEngine.Data;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// The admin's choices, read from the TranslationEngineSettings and TranslationPairOverrides rows on every call (SW-943
// K5), so a write shows at the next sentence. The settings row is created from Translation:DefaultModel on the first
// read and never overwritten by config afterwards. Without a configured default there is no row to seed and no default.
[RegisterSingleton(For = typeof(IEngineSettings))]
public sealed class EngineSettings(IServiceScopeFactory scopes, TranslationModelCatalogue catalogue, TimeProvider time) : IEngineSettings
{
    public async Task<EngineSettingsSnapshot> CurrentAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var settings = await db.TranslationEngineSettings.AsNoTracking().SingleOrDefaultAsync(cancellationToken);
        if (settings is null && catalogue.DefaultModel is { } seed)
        {
            settings = await SeedAsync(db, seed, cancellationToken);
        }
        var rows = await db.TranslationPairOverrides.AsNoTracking()
            .Where(row => row.RemovedAt == null)
            .OrderBy(row => row.LangA).ThenBy(row => row.LangB)
            .ToListAsync(cancellationToken);
        return new EngineSettingsSnapshot(
            settings?.DefaultModelId,
            [.. rows.Select(row => new PairOverride(row.LangA, row.LangB, row.ModelId, row.ChangedAt, row.ChangedByUserId))]);
    }

    // Two first reads may both insert Id = 1: the second hits the unique key and reads the row the first wrote.
    private async Task<TranslationEngineSettingsRow> SeedAsync(AppDbContext db, string seed, CancellationToken cancellationToken)
    {
        db.TranslationEngineSettings.Add(new TranslationEngineSettingsRow { DefaultModelId = seed, ChangedAt = time.GetUtcNow() });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, "PK_TranslationEngineSettings"))
        {
            db.ChangeTracker.Clear();
            return await db.TranslationEngineSettings.AsNoTracking().SingleAsync(cancellationToken);
        }
        return db.ChangeTracker.Entries<TranslationEngineSettingsRow>().Single().Entity;
    }
}
