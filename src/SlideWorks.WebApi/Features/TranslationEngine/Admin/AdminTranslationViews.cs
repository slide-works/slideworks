using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// Builds the admin translations view (K9) from the configured models, the admin's settings, live health and the last
// hour's metrics. Every flag, label and route is worked out here, so the client never decides which model translates a
// pair. Pair rows keep the settings' order.
[RegisterPerRequest(For = typeof(IAdminTranslationViews))]
public class AdminTranslationViews(
    TranslationModelCatalogue catalogue,
    IEngineSettings settings,
    IModelHealth health,
    ITranslationMetrics metrics,
    IModelCaller caller,
    IUserAccounts accounts,
    IDisplayDates dates,
    TimeProvider time) : IAdminTranslationViews
{
    public async Task<AdminTranslationsView> BuildAsync(CancellationToken cancellationToken)
    {
        var snapshot = await settings.CurrentAsync(cancellationToken);
        var languages = LanguageCatalogue.All;
        var statuses = catalogue.Models.ToDictionary(model => model.Id, model => health.StatusOf(model.Id), StringComparer.Ordinal);
        var down = statuses.Where(entry => entry.Value.State == ModelHealthState.Down).Select(entry => entry.Key).ToHashSet(StringComparer.Ordinal);
        var inputs = new RoutingInputs(
            [.. catalogue.Models.Select(model => new RoutableModel(model.Id, model.Languages))],
            snapshot.DefaultModelId,
            snapshot.Overrides,
            down);
        var names = snapshot.Overrides.Count == 0
            ? []
            : (await accounts.ListAsync()).ToDictionary(user => user.Id, user => user.Name);

        return new AdminTranslationsView(
            [.. catalogue.Models.Select(model => Card(model, statuses[model.Id]))],
            snapshot.DefaultModelId,
            DefaultMissing(snapshot.DefaultModelId, languages),
            [.. languages.Select(language => new AdminLanguage(language.Code, language.Name, language.EnglishName))],
            [.. snapshot.Overrides.Select(row => Row(row, snapshot.DefaultModelId, inputs, names))],
            RouteMap.Build(languages, inputs));
    }

    private AdminModelCard Card(TranslationModelOptions model, ModelHealthStatus status)
    {
        var window = metrics.LastHour(model.Id);
        return new AdminModelCard(
            model.Id,
            model.DisplayName,
            model.Adapter,
            model.Languages,
            Glossary: model.Adapter == ModelAdapter.HyMt2,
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
    private IReadOnlyList<string> DefaultMissing(string? defaultModelId, IReadOnlyList<Language> languages)
    {
        var listed = defaultModelId == null ? null : catalogue.Find(defaultModelId)?.Languages;
        return [.. languages.Select(language => language.Code).Where(code => listed == null || !listed.Contains(code, StringComparer.Ordinal))];
    }

    private AdminPairRow Row(PairOverride row, string? defaultModelId, RoutingInputs inputs, IReadOnlyDictionary<Guid, string> names)
    {
        var model = catalogue.Find(row.ModelId);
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
}
