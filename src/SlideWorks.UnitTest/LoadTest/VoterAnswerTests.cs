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

    [TestCase(2)]
    [TestCase(8)]
    public void Answer_WhenGrid_ShouldBeValid(int items)
    {
        var type = QuestionTypes.Find("grid").ShouldNotBeNull();
        var (ask, textCount) = AskAsAVoterReadsIt(type, new { items = Texts(items), x = new[] { "Easy", "Hard" }, y = new[] { "Small", "Big" } });
        var random = Dice.Seeded(1);

        var sent = Enumerable.Range(0, 1000).Select(guest => QuestionValues.For(ask, textCount, random, guest)).ToList();

        sent.Select(values => type.Check(type.Ask(Slots(new { x = new[] { "Easy", "Hard" }, y = new[] { "Small", "Big" } })), textCount, values))
            .Where(broken => broken != null).ShouldBeEmpty();
        // The most the app can have to send: every guest in a cell of their own for every idea.
        var results = type.Count(type.Ask(Slots(new { x = new[] { "Easy", "Hard" }, y = new[] { "Small", "Big" } })), textCount, sent)
            .ShouldBeOfType<QuestionResults.Grid>();
        results.Dots.ShouldNotBeNull().Count.ShouldBe(1000 * items);
    }

    [TestCase(0, 10)]
    [TestCase(-500, 500)]
    [TestCase(0, int.MaxValue)]
    public void Answer_WhenGuess_ShouldBeOneNumberSpreadOverTheRange(int lowest, int highest)
    {
        var (sent, refused) = Answers("guess", new { lowest, highest });

        refused.ShouldBeEmpty();
        sent.Select(values => values[0]).Distinct().Count().ShouldBeGreaterThan((int)Math.Min(10L, (long)highest - lowest));
    }

    [Test]
    public void Answer_WhenPin_ShouldBeAPlaceOfItsOwn()
    {
        var type = QuestionTypes.Find("pin").ShouldNotBeNull();
        var slots = new { image = new { image = "plan", alt = "A plan" } };
        var (ask, textCount) = AskAsAVoterReadsIt(type, slots);
        var random = Dice.Seeded(1);

        var sent = Enumerable.Range(0, 1000).Select(guest => QuestionValues.For(ask, textCount, random, guest)).ToList();

        sent.Select(values => type.Check(type.Ask(Slots(slots)), textCount, values)).Where(broken => broken != null).ShouldBeEmpty();
        type.Count(type.Ask(Slots(slots)), textCount, sent).ShouldBeOfType<QuestionResults.Pin>().Dots.ShouldNotBeNull().Count.ShouldBe(1000);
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
        QuestionValues.Refusal(new PollWire.Ask("matrix", 0, 0, null), PickChoice.RANDOM).ShouldNotBeNull().ShouldContain("'matrix'");
    }

    // One answer per seed, and what the app's check says against any of them.
    private static (List<IReadOnlyList<int>> Sent, List<string?> Refused) Answers(string layout, object slotsObject)
    {
        var type = QuestionTypes.Find(layout).ShouldNotBeNull();
        var ask = type.Ask(Slots(slotsObject));
        var (read, textCount) = AskAsAVoterReadsIt(type, slotsObject);

        var sent = Enumerable.Range(0, SEEDS).Select(seed => QuestionValues.For(read, textCount, Dice.Seeded(seed))).ToList();

        return (sent, sent.Select(values => type.Check(ask, textCount, values)).Where(broken => broken != null).Distinct().ToList());
    }

    private static (PollWire.Ask Ask, int TextCount) AskAsAVoterReadsIt(IQuestionType type, object slotsObject)
    {
        var slots = Slots(slotsObject);
        var read = JsonSerializer.Deserialize<PollWire.Ask>(JsonSerializer.Serialize(type.Ask(slots), PollWire.JSON), PollWire.JSON)!;
        return (read, type.Texts(slots).Count);
    }

    private static JsonElement Slots(object slots) => JsonSerializer.SerializeToElement(slots);

    private static string[] Texts(int count) => [.. Enumerable.Range(1, count).Select(i => $"Text {i}")];
}
