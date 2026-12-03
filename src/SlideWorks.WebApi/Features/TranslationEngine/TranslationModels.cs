using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The live model list (SW-1261 C3): the config models in config order, then the OpenRouter models an admin added (the live
// TranslationHostedModels rows, by CreatedAt then Id). Reads are synchronous on an immutable snapshot. ReloadAsync reads
// every row in a new scope and then swaps the snapshot; reloads on one pod run one at a time, so the snapshot never goes back
// to older rows, and a reload that fails throws to its caller and leaves the old snapshot in place. A live row whose Id is a
// config model's Id is skipped with a warning, and language codes no longer in LanguageCatalogue are dropped.
[RegisterSingleton]
public sealed class TranslationModels : IDisposable
{
    private readonly TranslationModelCatalogue catalogue;
    private readonly IServiceScopeFactory scopes;
    private readonly ILogger<TranslationModels> logger;
    private readonly SemaphoreSlim _reloading = new(1, 1);
    private readonly IDisposable _subscription;
    private Snapshot _snapshot;

    // Every pod reloads when another pod (or this one) adds or removes a model (C8). A failed reload is logged, not thrown: the
    // next health poll reloads again.
    public TranslationModels(
        TranslationModelCatalogue catalogue,
        IServiceScopeFactory scopes,
        ILogger<TranslationModels> logger,
        IPodSignals signals)
    {
        this.catalogue = catalogue;
        this.scopes = scopes;
        this.logger = logger;
        _snapshot = new Snapshot(catalogue.Models, new Dictionary<string, string>(StringComparer.Ordinal));
        _subscription = signals.Subscribe<HostedModelsChanged>(_ => ReloadFromSignalAsync());
    }

    public void Dispose() => _subscription.Dispose();

    private async Task ReloadFromSignalAsync()
    {
        try
        {
            await ReloadAsync(CancellationToken.None);
        }
        catch (Exception error)
        {
            logger.LogWarning(error, "Reloading the OpenRouter models after another pod changed them failed; the next health poll reloads them");
        }
    }

    public IReadOnlyList<TranslationModelOptions> Models => Volatile.Read(ref _snapshot).Models;

    // The configured Translation:DefaultModel, or null when it isn't set.
    public string? DefaultModel => catalogue.DefaultModel;

    // The model with this id, compared ordinally, or null when none is live.
    public TranslationModelOptions? Find(string id) =>
        Models.FirstOrDefault(model => string.Equals(model.Id, id, StringComparison.Ordinal));

    // The DisplayName of a soft-deleted OpenRouter model with this id, else null.
    public string? RemovedName(string id) => Volatile.Read(ref _snapshot).Removed.GetValueOrDefault(id);

    public async Task ReloadAsync(CancellationToken cancellationToken)
    {
        await _reloading.WaitAsync(cancellationToken);
        try
        {
            List<TranslationHostedModelRow> rows;
            using (var scope = scopes.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                rows = await db.TranslationHostedModels.AsNoTracking().ToListAsync(cancellationToken);
            }
            Volatile.Write(ref _snapshot, Build(rows));
        }
        finally
        {
            _reloading.Release();
        }
    }

    private Snapshot Build(List<TranslationHostedModelRow> rows)
    {
        var configIds = catalogue.Models.Select(model => model.Id).ToHashSet(StringComparer.Ordinal);
        var models = new List<TranslationModelOptions>(catalogue.Models);
        foreach (var row in rows.Where(row => row.RemovedAt == null).OrderBy(row => row.CreatedAt).ThenBy(row => row.Id, StringComparer.Ordinal))
        {
            if (configIds.Contains(row.Id))
            {
                logger.LogWarning("The OpenRouter model {Id} has the same Id as a config model, so the config model is used", row.Id);
                continue;
            }
            models.Add(Map(row));
        }
        var removed = rows.Where(row => row.RemovedAt != null).ToDictionary(row => row.Id, row => row.DisplayName, StringComparer.Ordinal);
        return new Snapshot(models.AsReadOnly(), removed);
    }

    private static TranslationModelOptions Map(TranslationHostedModelRow row)
    {
        var listed = JsonSerializer.Deserialize<string[]>(row.LanguagesJson) ?? [];
        return new TranslationModelOptions(
            row.Id,
            row.DisplayName,
            OpenRouterApi.SITE,
            ModelAdapter.OpenRouter,
            [.. LanguageCatalogue.All.Select(language => language.Code).Where(code => listed.Contains(code, StringComparer.Ordinal))],
            row.TimeoutMs,
            row.Parallel,
            null,
            new OpenRouterOptions(row.RemoteModel, row.DenyDataCollection, row.ReasoningOff, row.CreatedAt, row.CreatedByUserId));
    }

    private sealed record Snapshot(IReadOnlyList<TranslationModelOptions> Models, IReadOnlyDictionary<string, string> Removed);
}
