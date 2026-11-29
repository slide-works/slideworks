namespace SlideWorks.Core.TranslationEngine;

// Which model translates a pair (SW-943 K4, D2, D9, D12): pure, and the one place the rule lives. A pair is order-free.
// A model is usable when it is configured, lists both languages and is not down. The pair's override wins when its
// model is usable; otherwise the default takes over (FallbackToDefault with an override, Default without one); when
// neither is usable the result is None. A None is ModelDown when the first candidate (the override's model, then the
// default) that is configured and lists both languages is down, naming that model; otherwise it is NoModel with no
// model.
public static class TranslationRouting
{
    public static RouteDecision Resolve(string a, string b, RoutingInputs inputs)
    {
        var pair = PairKey.Of(a, b);
        var overrideModelId = inputs.Overrides.FirstOrDefault(row => PairKey.Of(row.A, row.B) == pair)?.ModelId;
        if (overrideModelId != null && IsUsable(overrideModelId, pair, inputs))
        {
            return new RouteDecision(overrideModelId, RouteKind.Override, RouteReason.Ok);
        }
        if (inputs.DefaultModelId != null && IsUsable(inputs.DefaultModelId, pair, inputs))
        {
            return new RouteDecision(inputs.DefaultModelId, overrideModelId != null ? RouteKind.FallbackToDefault : RouteKind.Default, RouteReason.Ok);
        }
        var wouldHaveUsed = new[] { overrideModelId, inputs.DefaultModelId }.FirstOrDefault(id => id != null && Supports(id, pair, inputs));
        return wouldHaveUsed != null
            ? new RouteDecision(wouldHaveUsed, RouteKind.None, RouteReason.ModelDown)
            : new RouteDecision(null, RouteKind.None, RouteReason.NoModel);
    }

    private static bool IsUsable(string modelId, PairKey pair, RoutingInputs inputs) =>
        Supports(modelId, pair, inputs) && !inputs.DownModelIds.Contains(modelId);

    // Configured, and lists both sides of the pair.
    private static bool Supports(string modelId, PairKey pair, RoutingInputs inputs) =>
        inputs.Models.FirstOrDefault(model => string.Equals(model.Id, modelId, StringComparison.Ordinal)) is { } model
        && model.Languages.Contains(pair.A, StringComparer.Ordinal)
        && model.Languages.Contains(pair.B, StringComparer.Ordinal);
}
