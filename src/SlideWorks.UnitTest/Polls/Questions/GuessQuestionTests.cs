using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class GuessQuestionTests
{
    private static readonly GuessQuestion Guess = new();
    private static readonly QuestionAsk.Guess Range = new(0, 500);

    [TestCase(0)]
    [TestCase(500)]
    public void Check_WhenAGuessIsAtAnEnd_ShouldPass(int value)
    {
        Guess.Check(Range, 0, [value]).ShouldBeNull();
    }

    [TestCase(-1)]
    [TestCase(501)]
    public void Check_WhenAGuessIsOutsideTheRange_ShouldSayTheRange(int value)
    {
        Guess.Check(Range, 0, [value]).ShouldBe("values[0]: must be 0 to 500");
    }

    [TestCase(new int[0])]
    [TestCase(new[] { 1, 2 })]
    public void Check_WhenThereIsNotOneNumber_ShouldAskForOne(int[] values)
    {
        Guess.Check(Range, 0, values).ShouldBe("values: expected 1 numbers");
    }

    [Test]
    public void Count_WhenGuessesAreEven_ShouldRoundTheMiddleHalfUp()
    {
        Middle(Range, 40, 10, 13, 2).ShouldBe(12);
    }

    [Test]
    public void Count_WhenGuessesAreOdd_ShouldTakeTheMiddleOne()
    {
        Middle(Range, 40, 2, 13).ShouldBe(13);
    }

    [Test]
    public void Count_WhenEveryGuessIsTheSame_ShouldPutThemInOneBin()
    {
        var results = Count(Range, 0, 0, 0);

        results.Middle.ShouldBe(0);
        results.Bins[0].Count.ShouldBe(3);
        results.Bins.Sum(bin => bin.Count).ShouldBe(3);
    }

    [Test]
    public void Count_WhenNobodyGuessed_ShouldHaveNoMiddle()
    {
        var results = Count(Range);

        results.Middle.ShouldBeNull();
        results.Bins.Count.ShouldBe(20);
        results.Bins.ShouldAllBe(bin => bin.Count == 0);
    }

    [Test]
    public void Count_WhenTheTwoMiddleGuessesAreHuge_ShouldNotOverflow()
    {
        Middle(new(0, int.MaxValue), int.MaxValue, int.MaxValue - 1).ShouldBe(int.MaxValue);
    }

    private static int? Middle(QuestionAsk.Guess range, params int[] guesses) => Count(range, guesses).Middle;

    private static QuestionResults.Guess Count(QuestionAsk.Guess range, params int[] guesses)
        => (QuestionResults.Guess)Guess.Count(range, 0, guesses.Select(guess => (IReadOnlyList<int>)[guess]).ToList());
}
