using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.UnitTest.TranslationEngine;

// TranslationRouting.Resolve (SW-943 K4), with the worked examples from the mockup's "How the engine picks a model".
[TestFixture]
public class TranslationRoutingTests
{
    private const string HY = "hy-mt2-1.8b";
    private const string GEMMA = "translategemma-4b";
    private const string REMOVED = "typhoon-translate";

    private static readonly RoutableModel _hy = new(HY, ["en", "th", "ja", "yue"]);
    private static readonly RoutableModel _gemma = new(GEMMA, ["en", "th", "ja"]);

    [Test]
    public void Resolve_WhenOverrideModelIsUsable_ShouldUseOverride()
    {
        var inputs = Inputs(HY, [Row("en", "th", GEMMA)]);

        TranslationRouting.Resolve("th", "en", inputs).ShouldBe(new RouteDecision(GEMMA, RouteKind.Override, RouteReason.Ok));
    }

    [Test]
    public void Resolve_WhenOverrideModelIsDown_ShouldFallBackToDefault()
    {
        var inputs = Inputs(HY, [Row("en", "th", GEMMA)], down: [GEMMA]);

        TranslationRouting.Resolve("th", "en", inputs).ShouldBe(new RouteDecision(HY, RouteKind.FallbackToDefault, RouteReason.Ok));
    }

    // The mockup's th → en with a row for a model a deploy removed: the default is used (D12).
    [Test]
    public void Resolve_WhenOverrideModelIsRemoved_ShouldFallBackToDefault()
    {
        var inputs = Inputs(HY, [Row("en", "th", REMOVED)]);

        TranslationRouting.Resolve("th", "en", inputs).ShouldBe(new RouteDecision(HY, RouteKind.FallbackToDefault, RouteReason.Ok));
    }

    // The mockup's yue → en with TranslateGemma as the default and no row: nothing to fall back to.
    [Test]
    public void Resolve_WhenDefaultLacksLanguage_ShouldReturnNoneWithNoModel()
    {
        var inputs = Inputs(GEMMA, []);

        TranslationRouting.Resolve("yue", "en", inputs).ShouldBe(new RouteDecision(null, RouteKind.None, RouteReason.NoModel));
    }

    [Test]
    public void Resolve_WhenDefaultIsDown_ShouldReturnNoneWithModelDown()
    {
        var inputs = Inputs(HY, [], down: [HY]);

        TranslationRouting.Resolve("en", "ja", inputs).ShouldBe(new RouteDecision(HY, RouteKind.None, RouteReason.ModelDown));
    }

    // One row covers both directions (D2), however the row's languages are ordered.
    [TestCase("th", "en")]
    [TestCase("en", "th")]
    public void Resolve_WhenPairIsReversed_ShouldMatchSameOverride(string from, string to)
    {
        var inputs = Inputs(HY, [Row("en", "th", GEMMA)]);

        TranslationRouting.Resolve(from, to, inputs).ShouldBe(new RouteDecision(GEMMA, RouteKind.Override, RouteReason.Ok));
    }

    // The mockup's en → ja: no row, so the default.
    [Test]
    public void Resolve_WhenNoOverride_ShouldUseDefault()
    {
        var inputs = Inputs(HY, [Row("en", "th", GEMMA)]);

        TranslationRouting.Resolve("en", "ja", inputs).ShouldBe(new RouteDecision(HY, RouteKind.Default, RouteReason.Ok));
    }

    // The mockup's yue → en with a Cantonese row to Hy-MT2 and TranslateGemma as the default: the row makes it work.
    [Test]
    public void Resolve_WhenOnlyOverrideSupportsPair_ShouldUseOverride()
    {
        var inputs = Inputs(GEMMA, [Row("en", "yue", HY)]);

        TranslationRouting.Resolve("yue", "en", inputs).ShouldBe(new RouteDecision(HY, RouteKind.Override, RouteReason.Ok));
    }

    // A model the health check never polled counts as up: only DownModelIds is down.
    [Test]
    public void Resolve_WhenOverrideModelIsDownAndDefaultLacksPair_ShouldReturnNoneNamingOverrideModel()
    {
        var inputs = Inputs(GEMMA, [Row("en", "yue", HY)], down: [HY]);

        TranslationRouting.Resolve("en", "yue", inputs).ShouldBe(new RouteDecision(HY, RouteKind.None, RouteReason.ModelDown));
    }

    // The override's model is gone, so the default is the model that would have been used, and it is down.
    [Test]
    public void Resolve_WhenOverrideModelIsRemovedAndDefaultIsDown_ShouldReturnNoneNamingDefault()
    {
        var inputs = Inputs(HY, [Row("en", "th", REMOVED)], down: [HY]);

        TranslationRouting.Resolve("en", "th", inputs).ShouldBe(new RouteDecision(HY, RouteKind.None, RouteReason.ModelDown));
    }

    [Test]
    public void Resolve_WhenNoDefaultAndNoOverride_ShouldReturnNoneWithNoModel()
    {
        var inputs = Inputs(null, []);

        TranslationRouting.Resolve("en", "th", inputs).ShouldBe(new RouteDecision(null, RouteKind.None, RouteReason.NoModel));
    }

    [Test]
    public void Resolve_WhenDefaultIsNotConfigured_ShouldReturnNoneWithNoModel()
    {
        var inputs = Inputs(REMOVED, []);

        TranslationRouting.Resolve("en", "th", inputs).ShouldBe(new RouteDecision(null, RouteKind.None, RouteReason.NoModel));
    }

    [TestCase("th", "en", "en-th")]
    [TestCase("en", "th", "en-th")]
    [TestCase("zh-Hant", "ja", "ja-zh-Hant")]
    public void PairKey_WhenEitherOrder_ShouldOrderOrdinally(string left, string right, string expected)
    {
        var key = PairKey.Of(left, right);

        key.ToString().ShouldBe(expected);
        key.ShouldBe(PairKey.Of(right, left));
    }

    private static RoutingInputs Inputs(string? defaultModelId, IReadOnlyList<PairOverride> overrides, IReadOnlyList<string>? down = null) =>
        new([_hy, _gemma], defaultModelId, overrides, (down ?? []).ToHashSet(StringComparer.Ordinal));

    private static PairOverride Row(string a, string b, string modelId) => new(a, b, modelId, DateTimeOffset.UnixEpoch, null);
}
