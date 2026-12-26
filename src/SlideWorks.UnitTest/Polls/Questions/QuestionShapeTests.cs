using System.Text.Json;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class QuestionShapeTests
{
    [TestCase("scales", """{"question":"Q","statements":["A","B"],"minLabel":"Low"}""", """{"question":"New","statements":["C","D"],"min":1,"max":5}""", "scales:2:1:5")]
    [TestCase("ranking", """{"question":"Q","items":["A","B","C"]}""", """{"question":"New","items":["D","E","F"],"find":"order"}""", "ranking:3:order")]
    [TestCase("points", """{"question":"Q","options":["A","B"]}""", """{"question":"New","options":["C","D"],"voting":"points"}""", "points:2:points")]
    public void Shape_WhenOnlyWordingChanges_ShouldStayTheSame(string layout, string before, string after, string shape)
    {
        ShapeOf(layout, before).ShouldBe(shape);
        ShapeOf(layout, after).ShouldBe(shape);
    }

    [TestCase("scales", """{"statements":["A"],"min":0,"max":5}""", "scales:1:0:5")]
    [TestCase("scales", """{"statements":["A"],"max":10}""", "scales:1:1:10")]
    [TestCase("ranking", """{"items":["A","B","C"],"find":"winner"}""", "ranking:3:winner")]
    [TestCase("points", """{"options":["A","B","C"],"voting":"quadratic"}""", "points:3:quadratic")]
    public void Shape_WhenWhatAnAnswerMeansChanges_ShouldSayWhat(string layout, string slots, string shape)
    {
        ShapeOf(layout, slots).ShouldBe(shape);
    }

    private const string GRID = """{"question":"Q","items":["A","B"],"x":["Easy","Hard"],"y":["Small","Big"]}""";

    [TestCase("grid", GRID, "grid:2")]
    [TestCase("guess", """{"question":"Q","lowest":0,"highest":1e9}""", "guess:0:1000000000")]
    [TestCase("pin", """{"question":"Q","image":{"image":"office-plan","alt":"A plan"}}""", "pin:office-plan")]
    public void Settings_WhenReadFromAShape_ShouldSayWhatTheRoundRanWith(string layout, string slots, string shape)
    {
        var type = QuestionTypes.Find(layout)!;

        ShapeOf(layout, slots).ShouldBe(shape);
        var written = JsonSerializer.Serialize(type.Settings(shape), JsonSerializerOptions.Web);

        written.ShouldBe(layout switch
        {
            "grid" => """{"items":2}""",
            "guess" => """{"lowest":0,"highest":1000000000}""",
            _ => """{"image":"office-plan"}""",
        });
    }

    [Test]
    public void Shape_WhenThePinsPictureChanges_ShouldChange()
    {
        var before = ShapeOf("pin", """{"question":"Q","image":{"image":"one","alt":"A plan"}}""");
        var reworded = ShapeOf("pin", """{"question":"New","image":{"image":"one","alt":"The office"}}""");
        var other = ShapeOf("pin", """{"question":"Q","image":{"image":"two","alt":"A plan"}}""");

        reworded.ShouldBe(before);
        other.ShouldNotBe(before);
    }

    [Test]
    public void Ask_WhenAGridsSlotsReadTheSame_ShouldBeEqual()
    {
        var grid = new GridQuestion();
        var slots = JsonSerializer.Deserialize<JsonElement>(GRID);
        var relabelled = JsonSerializer.Deserialize<JsonElement>(GRID.Replace("Big", "Huge", StringComparison.Ordinal));

        grid.Ask(slots).ShouldBe(grid.Ask(slots));
        grid.Ask(relabelled).Equals(grid.Ask(slots)).ShouldBeFalse();
    }

    [Test]
    public void WithoutDots_WhenResultsHaveDots_ShouldDropOnlyThem()
    {
        QuestionResults grid = new QuestionResults.Grid([new(1, 2), null], [[0, 10, 30, 1]]);
        QuestionResults pin = new QuestionResults.Pin([[10, 30, 1]], new(PinRegion.TopLeft, 1));

        var bareGrid = grid.WithoutDots().ShouldBeOfType<QuestionResults.Grid>();
        var barePin = pin.WithoutDots().ShouldBeOfType<QuestionResults.Pin>();

        bareGrid.Dots.ShouldBeEmpty();
        bareGrid.Rows.ShouldBe([new(1, 2), null]);
        barePin.Dots.ShouldBeEmpty();
        barePin.Busiest.ShouldBe(new(PinRegion.TopLeft, 1));
    }

    [Test]
    public void Guesses_WhenAGuessCloses_ShouldBeEveryGuessAscending()
    {
        IQuestionType guess = new GuessQuestion();

        guess.Guesses([[30], [0], [30], [7]]).ShouldBe([0, 7, 30, 30]);
    }

    [Test]
    public void Room_WhenRankingHasAnOrder_ShouldBeEachItemsPlace()
    {
        var results = new QuestionResults.Ranking([new(2m), new(1m), new(3m)], [1, 0, 2], null);

        new RankingQuestion().Room(new QuestionAsk.Ranking(RankingFind.Order), results).ShouldBe([2m, 1m, 3m]);
    }

    [TestCase(PointsVoting.Points, 60.5, 39.5)]
    [TestCase(PointsVoting.Quadratic, 121, 79)]
    public void Room_WhenPoints_ShouldBeTheAverageOrTheQuadraticTotal(PointsVoting voting, double first, double second)
    {
        var results = new QuestionResults.Points([new(60.5m, 121), new(39.5m, 79)], [0, 1]);

        new PointsQuestion().Room(new QuestionAsk.Points(voting), results).ShouldBe([(decimal)first, (decimal)second]);
    }

    private static string ShapeOf(string layout, string slots)
        => QuestionTypes.Find(layout)!.Shape(JsonSerializer.Deserialize<JsonElement>(slots));
}
