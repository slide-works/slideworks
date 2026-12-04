using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine.Admin;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime.LiveState;
using System.Text.Json;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// Adds and removes an OpenRouter model (SW-1261 C4). The rules run first and the commands never repeat one.
//
// Add: under the cross-pod lock it reads the live duplicate (refusal 13), the Ids and the taken set, and inserts under a
// savepoint. The lock only makes clashes rare: a lease can lapse, so the primary key has the last word. A clash on the key
// re-reads the Ids and tries the next suffix (5 attempts at most), and a clash on the live-RemoteModel index is refusal 13.
//
// Remove: the settings row is written first and the hosted row second, in one transaction, the order SetDefaultAsync uses, so
// the two never deadlock and either order of two racing calls ends with a default that is a live model. Each write is
// conditional and re-checks its rule on the committed row.
//
// Both commit, release the lock, reload this pod, tell the others and answer the refreshed view. A reload or a publish that
// fails after the commit is logged and the call still answers 200: the other pods catch up at their next health poll.
[RegisterPerRequest(For = typeof(IHostedModelCommands))]
public sealed class HostedModelCommands(
    AppDbContext db,
    TranslationModels models,
    IHostedModelRules rules,
    ILiveLocks locks,
    IPodSignals signals,
    TimeProvider time,
    ICurrentActor actor,
    IAdminTranslationViews views,
    ILogger<HostedModelCommands> logger) : IHostedModelCommands
{
    private const string LOCK = "translation-hosted-models";
    private const string NO_MODEL = "There is no OpenRouter model with that id.";
    private const string MODEL_KEY = "PK_TranslationHostedModels";
    private const string LIVE_MODEL_INDEX = "IX_TranslationHostedModels_RemoteModel_Live";
    private const string SETTINGS_KEY = "PK_TranslationEngineSettings";
    private const string INSERT_SAVEPOINT = "hosted_model_insert";
    private const string SETTINGS_SAVEPOINT = "settings_row";
    private const int MAX_ATTEMPTS = 5;

    public async Task<AdminTranslationsView> AddAsync(AddOpenRouterModelRequest request, CancellationToken cancellationToken)
    {
        var valid = await rules.CheckAddAsync(request, cancellationToken);
        string id;
        await using (await locks.AcquireAsync(LOCK, cancellationToken))
        {
            await RefuseLiveDuplicateAsync(valid.RemoteModel, cancellationToken);
            var taken = models.Models.Select(model => model.Id).ToHashSet(StringComparer.Ordinal);
            taken.UnionWith(await StoredIdsAsync(cancellationToken));
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            id = await InsertAsync(valid, taken, transaction, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        return await TellAndViewAsync(id, cancellationToken);
    }

    public async Task<AdminTranslationsView> RemoveAsync(string id, CancellationToken cancellationToken)
    {
        rules.CheckRemove(id);
        var displayName = await db.TranslationHostedModels.AsNoTracking()
            .Where(row => row.Id == id && row.RemovedAt == null)
            .Select(row => row.DisplayName)
            .SingleOrDefaultAsync(cancellationToken) ?? throw new NotFoundException(NO_MODEL);
        await using (await locks.AcquireAsync(LOCK, cancellationToken))
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await SoftDeleteAsync(id, displayName, transaction, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        return await TellAndViewAsync(id, cancellationToken);
    }

    private async Task RefuseLiveDuplicateAsync(string remoteModel, CancellationToken cancellationToken)
    {
        var live = await db.TranslationHostedModels.AsNoTracking()
            .Where(row => row.RemoteModel == remoteModel && row.RemovedAt == null)
            .Select(row => row.DisplayName)
            .FirstOrDefaultAsync(cancellationToken);
        if (live is not null)
        {
            throw new ConflictException(Duplicate(remoteModel, live));
        }
    }

    private Task<List<string>> StoredIdsAsync(CancellationToken cancellationToken)
        => db.TranslationHostedModels.AsNoTracking().Select(row => row.Id).ToListAsync(cancellationToken);

    private async Task<string> InsertAsync(
        ValidHostedModel valid, HashSet<string> taken, IDbContextTransaction transaction, CancellationToken cancellationToken)
    {
        var attempt = 0;
        while (true)
        {
            attempt++;
            var id = HostedModelIds.For(valid.RemoteModel, taken);
            db.TranslationHostedModels.Add(new TranslationHostedModelRow
            {
                Id = id,
                DisplayName = valid.DisplayName,
                RemoteModel = valid.RemoteModel,
                LanguagesJson = JsonSerializer.Serialize(valid.Languages),
                TimeoutMs = valid.TimeoutMs,
                Parallel = valid.Parallel,
                DenyDataCollection = valid.DenyDataCollection,
                ReasoningOff = valid.ReasoningOff,
                CreatedAt = time.GetUtcNow(),
                CreatedByUserId = actor.PresenterId,
            });
            // On Postgres a failed statement aborts the open transaction, so each attempt runs under a savepoint.
            await transaction.CreateSavepointAsync(INSERT_SAVEPOINT, cancellationToken);
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return id;
            }
            catch (DbUpdateException error) when (db.IsUniqueViolation(error, LIVE_MODEL_INDEX))
            {
                // Another add of this model got in between the duplicate read and the insert (the lock had lapsed).
                await transaction.RollbackToSavepointAsync(INSERT_SAVEPOINT, cancellationToken);
                db.ChangeTracker.Clear();
                var winner = await db.TranslationHostedModels.AsNoTracking()
                    .Where(row => row.RemoteModel == valid.RemoteModel && row.RemovedAt == null)
                    .Select(row => row.DisplayName)
                    .FirstOrDefaultAsync(cancellationToken);
                throw new ConflictException(Duplicate(valid.RemoteModel, winner ?? valid.RemoteModel));
            }
            catch (DbUpdateException error) when (attempt < MAX_ATTEMPTS && db.IsUniqueViolation(error, MODEL_KEY))
            {
                // Another row took this Id: add every Id now stored, and the clashing one, and take the next suffix.
                await transaction.RollbackToSavepointAsync(INSERT_SAVEPOINT, cancellationToken);
                db.ChangeTracker.Clear();
                taken.Add(id);
                taken.UnionWith(await StoredIdsAsync(cancellationToken));
            }
        }
    }

    private async Task SoftDeleteAsync(
        string id, string displayName, IDbContextTransaction transaction, CancellationToken cancellationToken)
    {
        await EnsureSettingsRowAsync(transaction, cancellationToken);
        var kept = await db.TranslationEngineSettings
            .Where(settings => settings.DefaultModelId != id)
            .ExecuteUpdateAsync(set => set.SetProperty(settings => settings.ChangedAt, settings => settings.ChangedAt), cancellationToken);
        var settingsExist = kept > 0 || await db.TranslationEngineSettings.AnyAsync(cancellationToken);
        if (settingsExist && kept == 0)
        {
            throw new ConflictException(IsDefault(displayName));
        }
        var now = time.GetUtcNow();
        var removed = await db.TranslationHostedModels
            .Where(row => row.Id == id && row.RemovedAt == null)
            .ExecuteUpdateAsync(set => set
                .SetProperty(row => row.RemovedAt, now)
                .SetProperty(row => row.RemovedByUserId, actor.PresenterId), cancellationToken);
        if (removed == 0)
        {
            throw new NotFoundException(NO_MODEL);
        }
        if (!settingsExist && await db.TranslationEngineSettings.AnyAsync(settings => settings.DefaultModelId == id, cancellationToken))
        {
            // No settings row could be written first (no default is configured to seed one), and a set-default committed one
            // for this model while the soft delete waited for its lock: the default must not end on a removed model.
            throw new ConflictException(IsDefault(displayName));
        }
    }

    // Both writes of C4 first make sure the singleton settings row exists, so the conditional writes serialise on a committed
    // row. The row is seeded from Translation:DefaultModel, as the first read does; with none configured there is nothing to
    // seed, and the caller checks the default again after its soft delete. A clash with a concurrent insert is ignored.
    private async Task EnsureSettingsRowAsync(IDbContextTransaction transaction, CancellationToken cancellationToken)
    {
        if (models.DefaultModel is not { } seed || await db.TranslationEngineSettings.AnyAsync(cancellationToken))
        {
            return;
        }
        db.TranslationEngineSettings.Add(new TranslationEngineSettingsRow { DefaultModelId = seed, ChangedAt = time.GetUtcNow() });
        await transaction.CreateSavepointAsync(SETTINGS_SAVEPOINT, cancellationToken);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, SETTINGS_KEY))
        {
            await transaction.RollbackToSavepointAsync(SETTINGS_SAVEPOINT, cancellationToken);
            db.ChangeTracker.Clear();
        }
    }

    private async Task<AdminTranslationsView> TellAndViewAsync(string id, CancellationToken cancellationToken)
    {
        await TryAsync(() => models.ReloadAsync(cancellationToken), id);
        await TryAsync(() => signals.PublishAsync(HostedModelsChanged.Instance), id);
        return await views.BuildAsync(cancellationToken);
    }

    private async Task TryAsync(Func<Task> step, string id)
    {
        try
        {
            await step();
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning(error, "Hosted model {Id} saved; telling the other pods failed", id);
        }
    }

    private static string IsDefault(string displayName) => $"{displayName} is the default model. Pick another default first.";

    private static string Duplicate(string remoteModel, string displayName) => $"{remoteModel} is already added as {displayName}.";
}
