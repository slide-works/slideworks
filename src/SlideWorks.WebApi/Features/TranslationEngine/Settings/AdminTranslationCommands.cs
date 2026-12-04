using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine.Admin;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// The admin's changes to which model translates which languages (SW-943 K9). Each checks the change, writes in one
// transaction, stamps ChangedAt and ChangedByUserId, and answers the refreshed view. A refusal changes nothing.
// Removing an override sets RemovedAt; rows are never deleted. A pair's path codes are only sorted, not validated: an
// unknown code or a/a simply has no row, so PUT and DELETE answer 404 (K9).
[RegisterPerRequest(For = typeof(IAdminTranslationCommands))]
public sealed class AdminTranslationCommands(
    AppDbContext db,
    TranslationModels models,
    TimeProvider time,
    ICurrentActor actor,
    IAdminTranslationViews views) : IAdminTranslationCommands
{
    private const string NOT_CONFIGURED = "That model isn't in the server config.";
    private const string SETTINGS_SAVEPOINT = "settings_row";
    private const string SETTINGS_KEY = "PK_TranslationEngineSettings";
    private const string DEBUG_SAVEPOINT = "debug_row";
    private const string DEBUG_KEY = "PK_TranslationDebugSettings";
    private const string LIVE_PAIR_INDEX = "IX_TranslationPairOverrides_Pair_Live";
    private const string NO_ROW = "That pair has no row.";

    public async Task<AdminTranslationsView> SetDefaultAsync(SetDefaultModelRequest request, CancellationToken cancellationToken)
    {
        var model = Configured(request.ModelId);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var now = time.GetUtcNow();
        var row = await db.TranslationEngineSettings.SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            db.TranslationEngineSettings.Add(new TranslationEngineSettingsRow { DefaultModelId = model.Id, ChangedAt = now, ChangedByUserId = actor.PresenterId });
            // On Postgres a failed statement aborts the open transaction, so the insert runs under a savepoint the clash rolls back to.
            await transaction.CreateSavepointAsync(SETTINGS_SAVEPOINT, cancellationToken);
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException error) when (db.IsUniqueViolation(error, SETTINGS_KEY))
            {
                // A first read seeded the row between the read and the save: change that row, as a normal PUT does.
                await transaction.RollbackToSavepointAsync(SETTINGS_SAVEPOINT, cancellationToken);
                db.ChangeTracker.Clear();
                row = await db.TranslationEngineSettings.SingleAsync(cancellationToken);
                Stamp(row, model.Id, now);
                await db.SaveChangesAsync(cancellationToken);
            }
        }
        else
        {
            Stamp(row, model.Id, now);
            await db.SaveChangesAsync(cancellationToken);
        }
        if (model.Adapter == ModelAdapter.OpenRouter)
        {
            // The settings row is written first and the hosted row second, as a remove does (C4): this write re-checks, on the
            // committed row, that the model is still live. 0 rows means it was removed, so nothing of this call is kept.
            var live = await db.TranslationHostedModels
                .Where(hosted => hosted.Id == model.Id && hosted.RemovedAt == null)
                .ExecuteUpdateAsync(set => set.SetProperty(hosted => hosted.Id, hosted => hosted.Id), cancellationToken);
            if (live == 0)
            {
                throw new BadRequestException(NOT_CONFIGURED);
            }
        }
        await transaction.CommitAsync(cancellationToken);
        return await views.BuildAsync(cancellationToken);
    }

    public async Task<AdminTranslationsView> AddPairAsync(AddPairRequest request, CancellationToken cancellationToken)
    {
        var (a, b) = PairCodes.Validated(request.A, request.B);
        var model = CoveringBoth(request.ModelId, a, b);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (await LiveAsync(a, b, cancellationToken) is not null)
        {
            throw new ConflictException(Duplicate(a, b));
        }
        var now = time.GetUtcNow();
        db.TranslationPairOverrides.Add(new TranslationPairOverrideRow
        {
            Id = Guid.NewGuid(),
            LangA = a,
            LangB = b,
            ModelId = model.Id,
            CreatedAt = now,
            ChangedAt = now,
            ChangedByUserId = actor.PresenterId,
        });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, LIVE_PAIR_INDEX))
        {
            // A second add of the same pair landed between the check and the save: the unique index refused it.
            throw new ConflictException(Duplicate(a, b));
        }
        await transaction.CommitAsync(cancellationToken);
        return await views.BuildAsync(cancellationToken);
    }

    public async Task<AdminTranslationsView> SetPairModelAsync(string a, string b, SetPairModelRequest request, CancellationToken cancellationToken)
    {
        var (first, second) = PairCodes.Sorted(a, b);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var row = await LiveAsync(first, second, cancellationToken) ?? throw new NotFoundException(NO_ROW);
        var model = CoveringBoth(request.ModelId, first, second);
        row.ModelId = model.Id;
        row.ChangedAt = time.GetUtcNow();
        row.ChangedByUserId = actor.PresenterId;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return await views.BuildAsync(cancellationToken);
    }

    public async Task<AdminTranslationsView> RemovePairAsync(string a, string b, CancellationToken cancellationToken)
    {
        var (first, second) = PairCodes.Sorted(a, b);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var row = await LiveAsync(first, second, cancellationToken) ?? throw new NotFoundException(NO_ROW);
        var now = time.GetUtcNow();
        row.RemovedAt = now;
        row.ChangedAt = now;
        row.ChangedByUserId = actor.PresenterId;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return await views.BuildAsync(cancellationToken);
    }

    public async Task<AdminTranslationsView> SetCaptionDebugAsync(SetCaptionDebugRequest request, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var now = time.GetUtcNow();
        var row = await db.TranslationDebugSettings.SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            db.TranslationDebugSettings.Add(new TranslationDebugSettingsRow { CaptionDebug = request.On, ChangedAt = now, ChangedByUserId = actor.PresenterId });
            // On Postgres a failed statement aborts the open transaction, so the insert runs under a savepoint the clash rolls back to.
            await transaction.CreateSavepointAsync(DEBUG_SAVEPOINT, cancellationToken);
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException error) when (db.IsUniqueViolation(error, DEBUG_KEY))
            {
                // Another admin made the row between the read and the save: change that row.
                await transaction.RollbackToSavepointAsync(DEBUG_SAVEPOINT, cancellationToken);
                db.ChangeTracker.Clear();
                row = await db.TranslationDebugSettings.SingleAsync(cancellationToken);
            }
        }
        if (row is not null)
        {
            row.CaptionDebug = request.On;
            row.ChangedAt = now;
            row.ChangedByUserId = actor.PresenterId;
            await db.SaveChangesAsync(cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
        return await views.BuildAsync(cancellationToken);
    }

    private void Stamp(TranslationEngineSettingsRow row, string modelId, DateTimeOffset now)
    {
        row.DefaultModelId = modelId;
        row.ChangedAt = now;
        row.ChangedByUserId = actor.PresenterId;
    }

    private Task<TranslationPairOverrideRow?> LiveAsync(string a, string b, CancellationToken cancellationToken)
        => db.TranslationPairOverrides.SingleOrDefaultAsync(row => row.LangA == a && row.LangB == b && row.RemovedAt == null, cancellationToken);

    private TranslationModelOptions Configured(string? modelId)
        => (modelId is null ? null : models.Find(modelId)) ?? throw new BadRequestException(NOT_CONFIGURED);

    private TranslationModelOptions CoveringBoth(string? modelId, string a, string b)
    {
        var model = Configured(modelId);
        if (!model.Languages.Contains(a, StringComparer.Ordinal) || !model.Languages.Contains(b, StringComparer.Ordinal))
        {
            throw new BadRequestException("That model doesn't cover both languages.");
        }
        return model;
    }

    private static string Duplicate(string a, string b)
        => $"{EnglishName(a)} ↔ {EnglishName(b)} already has a row. Change its model in the table.";

    private static string EnglishName(string code) => LanguageCatalogue.Find(code)?.EnglishName ?? code;
}
