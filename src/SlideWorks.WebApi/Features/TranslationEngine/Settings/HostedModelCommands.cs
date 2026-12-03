using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine.Admin;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using System.Text.Json;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

[RegisterPerRequest(For = typeof(IHostedModelCommands))]
public sealed class HostedModelCommands(
    AppDbContext db,
    TranslationModels models,
    IHostedModelRules rules,
    TimeProvider time,
    ICurrentActor actor,
    IAdminTranslationViews views) : IHostedModelCommands
{
    private const string NO_MODEL = "There is no OpenRouter model with that id.";

    public async Task<AdminTranslationsView> AddAsync(AddOpenRouterModelRequest request, CancellationToken cancellationToken)
    {
        // TODO: the C4 lock, Id retry, duplicate and default rules and HostedModelsChanged replace this.
        var valid = await rules.CheckAddAsync(request, cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var taken = models.Models.Select(model => model.Id).ToHashSet(StringComparer.Ordinal);
        taken.UnionWith(await db.TranslationHostedModels.Select(row => row.Id).ToListAsync(cancellationToken));
        db.TranslationHostedModels.Add(new TranslationHostedModelRow
        {
            Id = HostedModelIds.For(valid.RemoteModel, taken),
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
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        await models.ReloadAsync(cancellationToken);
        return await views.BuildAsync(cancellationToken);
    }

    public async Task<AdminTranslationsView> RemoveAsync(string id, CancellationToken cancellationToken)
    {
        // TODO: the C4 lock, Id retry, duplicate and default rules and HostedModelsChanged replace this.
        rules.CheckRemove(id);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var row = await db.TranslationHostedModels.SingleOrDefaultAsync(found => found.Id == id && found.RemovedAt == null, cancellationToken)
            ?? throw new NotFoundException(NO_MODEL);
        row.RemovedAt = time.GetUtcNow();
        row.RemovedByUserId = actor.PresenterId;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        await models.ReloadAsync(cancellationToken);
        return await views.BuildAsync(cancellationToken);
    }
}
