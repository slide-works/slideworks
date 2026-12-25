using System.Text.Json;
using SlideWorks.Core.Slides;
using SlideWorks.Core.Slides.Layouts;
using SlideWorks.Core.Translations;

namespace SlideWorks.UnitTest.Translations;

// The question layouts' texts are lines a language can translate; their settings are not.
[TestFixture]
public class QuestionLayoutLinesTests
{
    [Test]
    public void Of_WhenScales_ShouldListLabelsAndStatements()
    {
        var lines = Lines(ScalesLayout.Definition, """
            { "question": "How ready are we?", "statements": ["We ship weekly", "We can roll back"],
              "min": 0, "max": 5, "minLabel": "Not at all", "maxLabel": "Fully" }
            """);

        lines.ShouldBe([
            new SlotLine("/question", "How ready are we?"),
            new SlotLine("/statements/0", "We ship weekly"),
            new SlotLine("/statements/1", "We can roll back"),
            new SlotLine("/minLabel", "Not at all"),
            new SlotLine("/maxLabel", "Fully"),
        ]);
    }

    [Test]
    public void Of_WhenRanking_ShouldListItemsAndNotFind()
    {
        var lines = Lines(RankingLayout.Definition, """{ "question": "What first?", "items": ["Tests", "Builds"], "find": "winner" }""");

        lines.ShouldBe([
            new SlotLine("/question", "What first?"),
            new SlotLine("/items/0", "Tests"),
            new SlotLine("/items/1", "Builds"),
        ]);
    }

    [Test]
    public void Of_WhenPoints_ShouldListOptionsAndNotVoting()
    {
        var lines = Lines(PointsLayout.Definition, """{ "question": "What first?", "options": ["Tests", "Builds"], "voting": "quadratic" }""");

        lines.ShouldBe([
            new SlotLine("/question", "What first?"),
            new SlotLine("/options/0", "Tests"),
            new SlotLine("/options/1", "Builds"),
        ]);
    }

    private static IReadOnlyList<SlotLine> Lines(LayoutDefinition layout, string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return TranslatableLines.Of(layout, document.RootElement);
    }
}
