using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// "Every pair at a glance" (K9): one cell per unordered pair of catalogue languages (A < B by ordinal), each resolved by
// TranslationRouting.Resolve with the live inputs, so n(n-1)/2 cells.
public static class RouteMap
{
    public static IReadOnlyList<AdminRouteCell> Build(IReadOnlyList<Language> languages, RoutingInputs inputs)
    {
        var codes = languages.Select(language => language.Code).ToList();
        var cells = new List<AdminRouteCell>();
        for (var first = 0; first < codes.Count; first++)
        {
            for (var second = first + 1; second < codes.Count; second++)
            {
                var pair = PairKey.Of(codes[first], codes[second]);
                var decision = TranslationRouting.Resolve(pair.A, pair.B, inputs);
                cells.Add(new AdminRouteCell(pair.A, pair.B, decision.ModelId, decision.Kind, decision.Reason));
            }
        }
        return cells.AsReadOnly();
    }
}
