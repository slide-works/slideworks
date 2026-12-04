using System.Globalization;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// Builds the admin translations view (K9) from the configured models, the admin's settings, live health and the last
// hour's metrics. Every flag, label and route is worked out here, so the client never decides which model translates a
// pair. Pair rows keep the settings' order.
[RegisterPerRequest(For = typeof(IAdminTranslationViews))]
public class AdminTranslationViews(
    TranslationModels models,
    IEngineSettings settings,
    IModelHealth health,
    ITranslationMetrics metrics,
    IModelCaller caller,
    IUserAccounts accounts,
    IDisplayDates dates,
    OpenRouterSettings openRouter,
    ICaptionDebug debug,
    TimeProvider time) : IAdminTranslationViews
{
    public async Task<AdminTranslationsView> BuildAsync(CancellationToken cancellationToken)
    {
        // One read of the live model list: a reload between reads must not give the view two different lists.
        var live = models.Models;
        var snapshot = await settings.CurrentAsync(cancellationToken);
        var languages = LanguageCatalogue.All;
        var statuses = live.ToDictionary(model => model.Id, model => health.StatusOf(model.Id), StringComparer.Ordinal);
        var down = statuses.Where(entry => entry.Value.State == ModelHealthState.Down).Select(entry => entry.Key).ToHashSet(StringComparer.Ordinal);
        var inputs = new RoutingInputs(
            [.. live.Select(model => new RoutableModel(model.Id, model.Languages))],
            snapshot.DefaultModelId,
            snapshot.Overrides,
            down);
        var names = snapshot.Overrides.Count == 0 && !live.Any(model => model.OpenRouter != null)
            ? []
            : (await accounts.ListAsync()).ToDictionary(user => user.Id, user => user.Name);

        return new AdminTranslationsView(
            [.. live.Select(model => Card(model, statuses[model.Id]))],
            snapshot.DefaultModelId,
            DefaultMissing(snapshot.DefaultModelId, languages, live),
            [.. languages.Select(language => new AdminLanguage(language.Code, language.Name, language.EnglishName))],
            [.. snapshot.Overrides.Select(row => Row(row, snapshot.DefaultModelId, inputs, names, live))],
            RouteMap.Build(languages, inputs),
            openRouter.KeySet,
            [.. live.Where(model => model.OpenRouter != null).Select(model => OpenRouterEntry(model, statuses[model.Id], names))],
            RemovedModels(snapshot.Overrides, live),
            await debug.IsOnAsync(cancellationToken));
    }

    private AdminOpenRouterModel OpenRouterEntry(TranslationModelOptions model, ModelHealthStatus status, IReadOnlyDictionary<Guid, string> names)
    {
        var options = model.OpenRouter!;
        return new AdminOpenRouterModel(
            model.Id,
            options.RemoteModel,
            options.DenyDataCollection,
            options.ReasoningOff,
            CreditLeft(health.OpenRouterKey),
            HealthLabels.HintFor(status),
            dates.Ago(options.AddedAt),
            options.AddedByUserId is { } by && names.TryGetValue(by, out var name) ? name : null);
    }

    // Null until a key check has answered, "No limit" for a key without one, else dollars with two decimals.
    private static string? CreditLeft(OpenRouterKeyCheck check)
    {
        if (!check.Answered)
        {
            return null;
        }
        return check.LimitRemaining is { } left ? "$" + left.ToString("0.00", CultureInfo.InvariantCulture) : "No limit";
    }

    // Each removed OpenRouter model that a live pair row names, once, in pair row order.
    private List<AdminRemovedModel> RemovedModels(IReadOnlyList<PairOverride> overrides, IReadOnlyList<TranslationModelOptions> live) =>
        [.. overrides
            .Select(row => row.ModelId)
            .Distinct(StringComparer.Ordinal)
            .Where(id => Find(live, id) == null)
            .Select(id => (Id: id, Name: models.RemovedName(id)))
            .Where(entry => entry.Name != null)
            .Select(entry => new AdminRemovedModel(entry.Id, entry.Name!))];

    private AdminModelCard Card(TranslationModelOptions model, ModelHealthStatus status)
    {
        var window = metrics.LastHour(model.Id);
        return new AdminModelCard(
            model.Id,
            model.DisplayName,
            model.Adapter,
            model.Languages,
            Glossary: model.Adapter is ModelAdapter.HyMt2 or ModelAdapter.OpenRouter,
            status.State,
            HealthLabels.For(status, time),
            window.Calls,
            window.P50Ms,
            window.P95Ms,
            caller.BusySlots(model.Id),
            model.Parallel,
            model.TimeoutMs,
            model.Endpoint,
            model.Licence);
    }

    // Every catalogue code the default doesn't list; every code when there is no default model configured.
    private static IReadOnlyList<string> DefaultMissing(string? defaultModelId, IReadOnlyList<Language> languages, IReadOnlyList<TranslationModelOptions> live)
    {
        var listed = defaultModelId == null ? null : Find(live, defaultModelId)?.Languages;
        return [.. languages.Select(language => language.Code).Where(code => listed == null || !listed.Contains(code, StringComparer.Ordinal))];
    }

    private AdminPairRow Row(PairOverride row, string? defaultModelId, RoutingInputs inputs, IReadOnlyDictionary<Guid, string> names, IReadOnlyList<TranslationModelOptions> live)
    {
        var model = Find(live, row.ModelId);
        var supports = model != null
            && model.Languages.Contains(row.A, StringComparer.Ordinal)
            && model.Languages.Contains(row.B, StringComparer.Ordinal);
        var decision = TranslationRouting.Resolve(row.A, row.B, inputs);
        return new AdminPairRow(
            row.A,
            row.B,
            row.ModelId,
            ModelConfigured: model != null,
            supports,
            ModelUp: model != null && !inputs.DownModelIds.Contains(row.ModelId),
            SameAsDefault: string.Equals(row.ModelId, defaultModelId, StringComparison.Ordinal),
            decision.Kind == RouteKind.None ? null : decision.ModelId,
            decision.Kind,
            dates.Ago(row.ChangedAt),
            row.ChangedByUserId is { } by && names.TryGetValue(by, out var name) ? name : null);
    }

    private static TranslationModelOptions? Find(IReadOnlyList<TranslationModelOptions> live, string id) =>
        live.FirstOrDefault(model => string.Equals(model.Id, id, StringComparison.Ordinal));
}
