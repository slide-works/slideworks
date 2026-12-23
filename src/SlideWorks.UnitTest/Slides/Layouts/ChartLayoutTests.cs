using System.Text.Json;
using SlideWorks.Core.Slides;
using SlideWorks.Core.Slides.Layouts;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class ChartLayoutTests
{
    private const string BASE = """ "kind": "bar", "xLabels": ["a", "b"], "series": [{ "name": "s", "values": [1, 2] }] """;

    [Test]
    public void Validate_WhenChartHasACallout_ShouldAccept()
    {
        Validate($$"""{ "headline": "Lead time", {{BASE}}, "caption": "Median.", "callout": { "tone": "info", "text": "Cut the batch, not the scope." } }""").Errors.ShouldBeEmpty();
    }

    [Test]
    public void Count_WhenCalloutRevealsLast_ShouldBeOne()
    {
        Count($$"""{ "headline": "Lead time", {{BASE}}, "callout": { "tone": "info", "text": "c", "reveal": "last" } }""").ShouldBe(1);
        Count($$"""{ "headline": "Lead time", {{BASE}}, "callout": { "tone": "info", "text": "Cut the batch, not the scope." } }""").ShouldBe(0);
    }

    [Test]
    public void Validate_WhenTheEmphasisPhraseOccursTwice_ShouldRefuse()
    {
        Validate($$"""{ "headline": "Go fast and ship fast", {{BASE}}, "emphasis": [{ "text": "fast", "tone": "accent" }] }""").Errors.ShouldHaveSingleItem()
            .ShouldStartWith("chart.emphasis[0].text:");
    }

    [Test]
    public void Validate_WhenTheEmphasisPhraseIsInTheHeadline_ShouldAccept()
    {
        Validate($$"""{ "headline": "Lead time fell", {{BASE}}, "emphasis": [{ "text": "fell", "tone": "positive" }] }""").Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenTheCaptionIsTallerThanTheAside_ShouldRefuse()
    {
        // Wide letters fill the 408 px column in fewer characters, so 160 of them stand taller than the body once
        // a three-series legend shares the aside.
        const string THREE = """ "kind": "bar", "xLabels": ["a", "b"], "series": [{ "name": "One", "values": [1, 2] }, { "name": "Two", "values": [1, 2] }, { "name": "Three", "values": [1, 2] }] """;
        Validate($$"""{ "headline": "Lead time", {{THREE}}, "caption": "{{new string('W', 160)}}" }""").Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.caption: too much text to fit beside the chart; shorten the caption");
        Validate($$"""{ "headline": "Lead time", {{THREE}}, "caption": "{{string.Join(' ', Enumerable.Repeat("words", 26))}}" }""").Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenALegendAndACalloutShareTheBodyWithTheCaption_ShouldRefuseALongCaption()
    {
        var caption = string.Join(' ', Enumerable.Repeat("words", 26));
        var series = """[{ "name": "One", "values": [1, 2] }, { "name": "Two", "values": [1, 2] }, { "name": "Three", "values": [1, 2] }]""";
        string Slots(string callout) => $$"""{ "headline": "Lead time", "kind": "bar", "xLabels": ["a", "b"], "series": {{series}}, "caption": "{{caption}}", "callout": { "tone": "info", "text": "{{callout}}" } }""";
        Validate(Slots("Short.")).Errors.ShouldBeEmpty();
        Validate(Slots(new string('W', 220))).Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.caption: too much text to fit beside the chart; shorten the caption");
    }

    private const string TWO = """ "xLabels": ["a", "b", "c"], "series": [{ "name": "One", "values": [1, 2, 3] }, { "name": "Two", "values": [3, 2, 1] }] """;

    [Test]
    public void Validate_WhenHighlightIsPastTheSeries_ShouldRefuse()
    {
        Validate($$"""{ "headline": "Lead time", "kind": "line", {{TWO}}, "highlight": 3 }""").Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.highlight: at most 2 (the number of series)");
    }

    [Test]
    public void Validate_WhenHighlightIsFourWithTwoSeries_ShouldUseTheSeriesCountWording()
    {
        Validate($$"""{ "headline": "Lead time", "kind": "line", {{TWO}}, "highlight": 4 }""").Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.highlight: at most 2 (the number of series)");
    }

    [Test]
    public void Validate_WhenHighlightIsFarPastTheSeries_ShouldStillRefuseIt()
    {
        Validate($$"""{ "headline": "Lead time", "kind": "line", {{TWO}}, "highlight": 100 }""").Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.highlight: at most 99");
    }

    [Test]
    public void Validate_WhenHighlightIsWrittenAsADecimalPointZero_ShouldAccept()
    {
        Validate($$"""{ "headline": "Lead time", "kind": "line", {{TWO}}, "highlight": 2.0 }""").Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenHighlightIsNotAWholeNumber_ShouldRefuse()
    {
        Validate($$"""{ "headline": "Lead time", "kind": "line", {{TWO}}, "highlight": 1.5 }""").Errors.ShouldHaveSingleItem()
            .ShouldStartWith("chart.highlight:");
    }

    [Test]
    public void Validate_WhenHighlightHasOneSeriesOrIsStacked_ShouldAccept()
    {
        Validate($$"""{ "headline": "Lead time", {{BASE}}, "highlight": 1 }""").Errors.ShouldBeEmpty();
        Validate($$"""{ "headline": "Lead time", "kind": "stacked", {{TWO}}, "highlight": 2 }""").Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenCompareHasTheWrongNumberOfValues_ShouldRefuse()
    {
        Validate($$"""{ "headline": "Lead time", "kind": "line", {{TWO}}, "compare": { "name": "Target", "values": [1, 2, 3, 4, 5] } }""").Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.compare.values: 5 values, but there are 3 xLabels");
        Validate($$"""{ "headline": "Lead time", "kind": "line", {{TWO}}, "compare": { "name": "Target", "values": [1, 2, 3] } }""").Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenCompareGoesWithStacked_ShouldRefuse()
    {
        Validate($$"""{ "headline": "Lead time", "kind": "stacked", {{TWO}}, "compare": { "name": "Target", "values": [1, 2, 3] } }""").Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.compare: not allowed with kind stacked");
    }

    [Test]
    public void Validate_WhenStackedHasANegativeValue_ShouldNameIt()
    {
        Validate("""{ "headline": "Lead time", "kind": "stacked", "xLabels": ["a", "b"], "series": [{ "name": "One", "values": [1, 2] }, { "name": "Two", "values": [-1, 2] }] }""").Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.series[1].values[0]: at least 0 with kind stacked");
        Validate("""{ "headline": "Lead time", "kind": "bar", "xLabels": ["a", "b"], "series": [{ "name": "One", "values": [-1, 2] }] }""").Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenAMarkerGoesWithAHighlight_ShouldAccept()
    {
        Validate($$"""{ "headline": "Lead time", "kind": "line", {{TWO}}, "highlight": 1, "marker": { "x": 2, "label": "Launch" } }""").Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenAHighlightReplacesTheLegend_ShouldLetTheCaptionHaveTheWholeAside()
    {
        const string THREE = """ "kind": "bar", "xLabels": ["a", "b"], "series": [{ "name": "One", "values": [1, 2] }, { "name": "Two", "values": [1, 2] }, { "name": "Three", "values": [1, 2] }] """;
        var caption = new string('W', 160);
        Validate($$"""{ "headline": "Lead time", {{THREE}}, "caption": "{{caption}}" }""").Errors.ShouldHaveSingleItem()
            .ShouldBe("chart.caption: too much text to fit beside the chart; shorten the caption");
        Validate($$"""{ "headline": "Lead time", {{THREE}}, "highlight": 1, "caption": "{{caption}}" }""").Errors.ShouldBeEmpty();
    }

    private static SlideValidationResult Validate(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate(ChartLayout.Definition, document.RootElement, FitWidths.Default, "light");
    }

    private static int Count(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideSteps.Count(ChartLayout.Definition, document.RootElement);
    }
}
