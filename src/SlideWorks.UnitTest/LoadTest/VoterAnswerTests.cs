using System.Text.Json;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.LoadTest;

namespace SlideWorks.UnitTest.LoadTest;

// What a voter sends a question is checked by the app's own rules (IQuestionType.Check), for an "ask" read as the voter reads
// it: written by the app's type from a slide's slots.
[TestFixture]
public class VoterAnswerTests
{
    private const int SEEDS = 500;

    [TestCase(3)]
    [TestCase(8)]
    public void Answer_WhenRanking_ShouldBeAValidOrder(int items)
    {
        Answers("ranking", new { items = Texts(items), find = "winner" }).Refused.ShouldBeEmpty();
    }

    [TestCase(1, 1, 5)]
    [TestCase(8, 1, 10)]
    [TestCase(1, 0, 2)]
    [TestCase(8, 0, 9)]
    public void Answer_WhenScales_ShouldBeAScorePerStatement(int statements, int min, int max)
    {
        var (sent, refused) = Answers("scales", new { statements = Texts(statements), min, max });

        refused.ShouldBeEmpty();
        sent.SelectMany(values => values).Distinct().Order().ShouldBe(Enumerable.Range(min, max - min + 1));
    }

    [TestCase(2, "points")]
    [TestCase(8, "points")]
    [TestCase(2, "quadratic")]
    [TestCase(8, "quadratic")]
    public void Answer_WhenPoints_ShouldSpendWithinTheBudget(int options, string voting)
    {
        Answers("points", new { options = Texts(options), voting }).Refused.ShouldBeEmpty();
    }

    [Test]
    public void Answer_WhenTheSeedIsTheSame_ShouldRepeat()
    {
        var ask = new PollWire.Ask("ranking", 0, 0, null);

        QuestionValues.For(ask, 8, Dice.Seeded(7)).ShouldBe(QuestionValues.For(ask, 8, Dice.Seeded(7)));
        QuestionValues.For(ask, 8, Dice.Seeded(7)).ShouldNotBe(QuestionValues.For(ask, 8, Dice.Seeded(8)));
    }

    [Test]
    public void Refusal_WhenPoll_ShouldBeNullWhateverThePick()
    {
        QuestionValues.Refusal(null, "0,2").ShouldBeNull();
    }

    [Test]
    public void Refusal_WhenAQuestionHasAPick_ShouldSayPickIsForAPoll()
    {
        QuestionValues.Refusal(new PollWire.Ask("scales", 1, 5, null), "1").ShouldNotBeNull().ShouldStartWith("--pick is for a poll");
    }

    [Test]
    public void Refusal_WhenTheTypeIsNotOneTheToolAnswers_ShouldNameIt()
    {
        QuestionValues.Refusal(new PollWire.Ask("pin", 0, 0, null), PickChoice.RANDOM).ShouldNotBeNull().ShouldContain("'pin'");
    }

    // One answer per seed, and what the app's check says against any of them.
    private static (List<IReadOnlyList<int>> Sent, List<string?> Refused) Answers(string layout, object slotsObject)
    {
        var type = QuestionTypes.Find(layout).ShouldNotBeNull();
        var slots = JsonSerializer.SerializeToElement(slotsObject);
        var ask = type.Ask(slots);
        var read = JsonSerializer.Deserialize<PollWire.Ask>(JsonSerializer.Serialize(ask, PollWire.JSON), PollWire.JSON)!;
        var textCount = type.Texts(slots).Count;

        var sent = Enumerable.Range(0, SEEDS).Select(seed => QuestionValues.For(read, textCount, Dice.Seeded(seed))).ToList();

        return (sent, sent.Select(values => type.Check(ask, textCount, values)).Where(broken => broken != null).Distinct().ToList());
    }

    private static string[] Texts(int count) => [.. Enumerable.Range(1, count).Select(i => $"Text {i}")];
}
