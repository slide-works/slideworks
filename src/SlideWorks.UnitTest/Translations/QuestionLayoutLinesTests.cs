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

    [Test]
    public void Of_WhenGrid_ShouldListFourLabels()
    {
        var lines = Lines(GridLayout.Definition, """
            { "question": "Where should each idea go?", "items": ["Faster builds"],
              "x": ["Low effort", "High effort"], "y": ["Low value", "High value"] }
            """);

        lines.ShouldBe([
            new SlotLine("/question", "Where should each idea go?"),
            new SlotLine("/items/0", "Faster builds"),
            new SlotLine("/x/0", "Low effort"),
            new SlotLine("/x/1", "High effort"),
            new SlotLine("/y/0", "Low value"),
            new SlotLine("/y/1", "High value"),
        ]);
    }

    [Test]
    public void Of_WhenGuess_ShouldListTheQuestionOnly()
    {
        var lines = Lines(GuessLayout.Definition, """{ "question": "How many?", "lowest": 0, "highest": 100 }""");

        lines.ShouldBe([new SlotLine("/question", "How many?")]);
    }

    [Test]
    public void Of_WhenPin_ShouldListTheQuestionOnly()
    {
        var lines = Lines(PinLayout.Definition, """{ "question": "Where?", "image": { "image": "img_sample0001", "alt": "A story map" } }""");

        lines.ShouldBe([new SlotLine("/question", "Where?")]);
    }

    private static IReadOnlyList<SlotLine> Lines(LayoutDefinition layout, string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return TranslatableLines.Of(layout, document.RootElement);
    }
}
