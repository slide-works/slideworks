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
