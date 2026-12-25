using System.Text;
using System.Text.Json;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class PinQuestionTests
{
    private static readonly PinQuestion Pin = new();
    private static readonly QuestionAsk.Pin Plan = new(new QuestionAsk.Picture("plan", "A floor plan"));

    [TestCase(new[] { -1, 500 }, "values[0]: must be 0 to 1000")]
    [TestCase(new[] { 500, 1001 }, "values[1]: must be 0 to 1000")]
    public void Check_WhenAPinIsOutside_ShouldNameTheValue(int[] values, string expected)
    {
        Pin.Check(Plan, 0, values).ShouldBe(expected);
    }

    [TestCase(new int[0])]
    [TestCase(new[] { 500 })]
    [TestCase(new[] { 1, 2, 3, 4 })]
    public void Check_WhenItIsNotOnePin_ShouldAskForTwoNumbers(int[] values)
    {
        Pin.Check(Plan, 0, values).ShouldBe("values: expected 2 numbers");
    }

    [TestCase(0, 0)]
    [TestCase(1000, 1000)]
    [TestCase(0, 1000)]
    public void Check_WhenAPinIsInACorner_ShouldPass(int x, int y)
    {
        Pin.Check(Plan, 0, [x, y]).ShouldBeNull();
    }

    [Test]
    public void Count_WhenPinsGatherTopLeft_ShouldNameTheRegion()
    {
        var results = Count([100, 100], [105, 110], [200, 50], [900, 900]);

        results.Busiest.ShouldBe(new QuestionResults.BusiestSpot(PinRegion.TopLeft, 3));
        Dots(results).ShouldBe(["110,110,2", "210,50,1", "910,910,1"]);
    }

    // x from the left, y from the top. The lines between the thirds fall between 333 and 334, and 666 and 667.
    [TestCase(0, 0, PinRegion.TopLeft)]
    [TestCase(333, 333, PinRegion.TopLeft)]
    [TestCase(334, 333, PinRegion.Top)]
    [TestCase(667, 0, PinRegion.TopRight)]
    [TestCase(333, 334, PinRegion.Left)]
    [TestCase(334, 334, PinRegion.Middle)]
    [TestCase(666, 666, PinRegion.Middle)]
    [TestCase(667, 666, PinRegion.Right)]
    [TestCase(0, 667, PinRegion.BottomLeft)]
    [TestCase(666, 667, PinRegion.Bottom)]
    [TestCase(1000, 1000, PinRegion.BottomRight)]
    public void Count_WhenAPinIsBesideALine_ShouldTakeTheThirdItIsIn(int x, int y, PinRegion region)
    {
        Count([x, y]).Busiest.ShouldBe(new QuestionResults.BusiestSpot(region, 1));
    }

    // Both pins share the dot at 330, and are each counted in their own third.
    [Test]
    public void Count_WhenOneDotCrossesALine_ShouldCountThePinsAndNotTheDot()
    {
        var results = Count([333, 0], [334, 0], [500, 0]);

        results.Busiest.ShouldBe(new QuestionResults.BusiestSpot(PinRegion.Top, 2));
        Dots(results).ShouldBe(["330,10,2", "510,10,1"]);
    }

    [TestCase(PinRegion.TopRight, new[] { 100, 500, 900, 100 })]
    [TestCase(PinRegion.Left, new[] { 500, 500, 100, 500 })]
    [TestCase(PinRegion.Bottom, new[] { 900, 900, 500, 900 })]
    public void Count_WhenTwoRegionsTie_ShouldTakeTheFirstInOrder(PinRegion first, int[] pins)
    {
        Count([pins[0], pins[1]], [pins[2], pins[3]]).Busiest.ShouldBe(new QuestionResults.BusiestSpot(first, 1));
        Count([pins[2], pins[3]], [pins[0], pins[1]]).Busiest.ShouldBe(new QuestionResults.BusiestSpot(first, 1));
    }

    [Test]
    public void Count_WhenEveryPinIsOnOneSpot_ShouldSendOneDot()
    {
        var results = Count(Enumerable.Range(0, 1000).Select(_ => new[] { 1000, 0 }).ToArray());

        Dots(results).ShouldBe(["990,10,1000"]);
        results.Busiest.ShouldBe(new QuestionResults.BusiestSpot(PinRegion.TopRight, 1000));
    }

    [Test]
    public void Count_WhenNobodyAnswered_ShouldHaveNoDotsAndNoBusiestSpot()
    {
        var results = Count();

        results.Dots.ShouldBeEmpty();
        results.Busiest.ShouldBeNull();
        Pin.Room(Plan, results).ShouldBeNull();
    }

    [Test]
    public void Count_WhenTheAnswersComeInAnotherOrder_ShouldGiveTheSameJson()
    {
        var answers = Enumerable.Range(0, 200).Select(guest => new[] { guest * 37 % 1001, guest * 91 % 1001 }).ToArray();
        var shuffled = Enumerable.Range(0, answers.Length).Select(i => answers[i * 77 % answers.Length]).ToArray();

        Json(Count(shuffled)).ShouldBe(Json(Count(answers)));
        Json(Count(answers.Reverse().ToArray())).ShouldBe(Json(Count(answers)));
    }

    [Test]
    public void Count_WhenAThousandPinsAreApart_ShouldSendADotEach()
    {
        var results = Count(Enumerable.Range(0, 1000).Select(guest => new[] { guest % 50 * 20, guest / 50 * 20 }).ToArray());

        TestContext.Out.WriteLine($"{results.Dots.Count} dots, {Encoding.UTF8.GetByteCount(Json(results))} bytes of JSON");
        results.Dots.Count.ShouldBe(1000);
    }

    private static QuestionResults.Pin Count(params int[][] answers)
        => Pin.Count(Plan, 0, answers).ShouldBeOfType<QuestionResults.Pin>();

    private static IEnumerable<string> Dots(QuestionResults.Pin results) => results.Dots.Select(dot => string.Join(',', dot));

    private static string Json(QuestionResults results) => JsonSerializer.Serialize(results, JsonSerializerOptions.Web);
}
