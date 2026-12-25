using System.Text;
using System.Text.Json;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class GridQuestionTests
{
    private static readonly GridQuestion Grid = new();
    private static readonly QuestionAsk.Grid Axes = new(["Easy", "Hard"], ["Small gain", "Big gain"]);

    [TestCase(new[] { 1, 2 }, "values: expected 4 numbers")]
    [TestCase(new[] { 1, 2, 3, 4, 5 }, "values: expected 4 numbers")]
    [TestCase(new[] { -1, 2, 3, 4 }, "values[0]: must be 0 to 1000")]
    [TestCase(new[] { 1, 2, 3, 1001 }, "values[3]: must be 0 to 1000")]
    public void Check_WhenTheValuesAreNotTwoPlacesOnTheGrid_ShouldNameTheRule(int[] values, string expected)
    {
        Grid.Check(Axes, 2, values).ShouldBe(expected);
    }

    [Test]
    public void Check_WhenEveryValueIsAnEnd_ShouldPass()
    {
        Grid.Check(Axes, 2, [0, 1000, 1000, 0]).ShouldBeNull();
    }

    [Test]
    public void Count_WhenTwoGuestsDisagree_ShouldAverageAndKeepBothDots()
    {
        var results = Count(2, [100, 900, 500, 500], [700, 300, 500, 500]);

        results.Rows.ShouldBe([new QuestionResults.GridRow(400, 600), new QuestionResults.GridRow(500, 500)]);
        Dots(results).ShouldBe(["0,110,910,1", "0,710,310,1", "1,510,510,2"]);
    }

    [Test]
    public void Count_WhenGuestsShareACell_ShouldCountThemInOneDot()
    {
        var results = Count(1, [300, 800], [319, 819], [320, 819]);

        Dots(results).ShouldBe(["0,310,810,2", "0,330,810,1"]);
    }

    [Test]
    public void Count_WhenPlacesAreAtTheEnds_ShouldPutThemInTheFirstAndLastCells()
    {
        var results = Count(2, [0, 0, 1000, 1000]);

        results.Rows.ShouldBe([new QuestionResults.GridRow(0, 0), new QuestionResults.GridRow(1000, 1000)]);
        Dots(results).ShouldBe(["0,10,10,1", "1,990,990,1"]);
    }

    [Test]
    public void Count_WhenAnAverageEndsInAHalf_ShouldRoundAwayFromZero()
    {
        var results = Count(1, [0, 2], [1, 3]);

        results.Rows.ShouldBe([new QuestionResults.GridRow(1, 3)]);
    }

    [Test]
    public void Count_WhenNobodyAnswered_ShouldHaveNoPlacesAndNoDots()
    {
        var results = Count(3);

        results.Rows.ShouldBe([null, null, null]);
        results.Dots.ShouldBeEmpty();
        Grid.Room(Axes, results).ShouldBeNull();
    }

    [Test]
    public void Count_WhenTheAnswersComeInAnotherOrder_ShouldGiveTheSameJson()
    {
        var answers = Enumerable.Range(0, 200)
            .Select(guest => new[] { guest * 37 % 1001, guest * 91 % 1001, guest * 13 % 1001, guest % 3 * 500 })
            .ToArray();
        var shuffled = Enumerable.Range(0, answers.Length).Select(i => answers[i * 77 % answers.Length]).ToArray();

        Json(Count(2, shuffled)).ShouldBe(Json(Count(2, answers)));
        Json(Count(2, answers.Reverse().ToArray())).ShouldBe(Json(Count(2, answers)));
    }

    // The longest list a room of 1,000 can make: every guest in a cell of their own for each of the eight ideas.
    [Test]
    public void Count_WhenAThousandGuestsPlaceEightIdeasApart_ShouldStayUnderTwentyThousandDots()
    {
        var answers = Enumerable.Range(0, 1000)
            .Select(guest => Enumerable.Range(0, 8).SelectMany(_ => new[] { (guest % 50 * 20) + 19, 999 - (guest / 50 * 20) }).ToArray())
            .ToArray();

        var results = Count(8, answers);

        var bytes = Encoding.UTF8.GetByteCount(Json(results));
        TestContext.Out.WriteLine($"{results.Dots!.Count} dots, {bytes} bytes of JSON");
        results.Dots.Count.ShouldBe(8000);
        results.Dots.Sum(dot => dot[3]).ShouldBe(8000);
        bytes.ShouldBeLessThan(130_000);
    }

    private static QuestionResults.Grid Count(int items, params int[][] answers)
        => Grid.Count(Axes, items, answers).ShouldBeOfType<QuestionResults.Grid>();

    private static IEnumerable<string> Dots(QuestionResults.Grid results) => results.Dots!.Select(dot => string.Join(',', dot));

    private static string Json(QuestionResults results) => JsonSerializer.Serialize(results, JsonSerializerOptions.Web);
}
