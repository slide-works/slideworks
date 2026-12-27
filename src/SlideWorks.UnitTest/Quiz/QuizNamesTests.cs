using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.UnitTest.Quiz;

[TestFixture]
public class QuizNamesTests
{
    private const string GRINNING = "\U0001F600";
    private const string FAMILY = "\U0001F468\u200D\U0001F469\u200D\U0001F467";

    private static HashSet<string> Keys(params string[] names) => [.. names.Select(QuizNames.KeyOf)];

    // Named, because characters that draw nothing make two cases read the same, and one of them would not run.
    [TestCase("", TestName = "Check_WhenOnlyInvisibleCharacters_ShouldBeRequired(empty)")]
    [TestCase("   \t\n ", TestName = "Check_WhenOnlyInvisibleCharacters_ShouldBeRequired(spaces)")]
    [TestCase("\u200B\u200C\u200D\u2060\uFEFF", TestName = "Check_WhenOnlyInvisibleCharacters_ShouldBeRequired(zero width)")]
    [TestCase("\u3164 \u2800\u00AD\uFE0F\u0001", TestName = "Check_WhenOnlyInvisibleCharacters_ShouldBeRequired(blank letters)")]
    [TestCase("\U000E0041\uE000", TestName = "Check_WhenOnlyInvisibleCharacters_ShouldBeRequired(tag and private use)")]
    public void Check_WhenOnlyInvisibleCharacters_ShouldBeRequired(string name)
    {
        QuizNames.Check(name).ShouldBe(new QuizNameCheck.Refused("name_required"));
    }

    [TestCase("  Ploy\t \n Noor ", "Ploy Noor", "ploy noor")]
    [TestCase("Pl\u200Boy\u202E\u0007", "Ploy", "ploy")]
    [TestCase("P\u200Dloy\u200D", "P\u200Dloy", "ploy")]
    [TestCase("ploy ", "ploy", "ploy")]
    [TestCase("\u0E2A\u0E21\u0E0A\u0E32\u0E22", "\u0E2A\u0E21\u0E0A\u0E32\u0E22", "\u0E2A\u0E21\u0E0A\u0E32\u0E22")]
    [TestCase("\u0646\u0648\u0631", "\u0646\u0648\u0631", "\u0646\u0648\u0631")]
    [TestCase("\u0645\u06CC\u200C\u0631\u0645", "\u0645\u06CC\u200C\u0631\u0645", "\u0645\u06CC\u0631\u0645")]
    [TestCase("\u2764\uFE0F", "\u2764\uFE0F", "\u2764")]
    [TestCase(FAMILY, FAMILY, "\U0001F468\U0001F469\U0001F467")]
    public void Check_WhenAccepted_ShouldGiveTheCleanNameAndKey(string typed, string name, string key)
    {
        QuizNames.Check(typed).ShouldBe(new QuizNameCheck.Accepted(name, key));
    }

    [TestCase("\uFF30\uFF2C\uFF2F\uFF39")]
    [TestCase("ploy ")]
    [TestCase("Ploy")]
    public void Key_WhenFullWidth_ShouldMatchThePlainName(string name)
    {
        QuizNames.KeyOf(name).ShouldBe("ploy");
    }

    [Test]
    public void Check_WhenTwentyEmoji_ShouldBeAccepted()
    {
        var name = string.Concat(Enumerable.Repeat(GRINNING, 20));

        QuizNames.Check(name).ShouldBeOfType<QuizNameCheck.Accepted>().Name.ShouldBe(name);
    }

    [TestCase("a", 21)]
    [TestCase(GRINNING, 21)]
    [TestCase(FAMILY, 11)]
    public void Check_WhenTooLong_ShouldBeRefused(string element, int times)
    {
        var name = string.Concat(Enumerable.Repeat(element, times));

        QuizNames.Check(name).ShouldBe(new QuizNameCheck.Refused("name_too_long"));
    }

    [TestCase("shit")]
    [TestCase("Ploy SHIT!")]
    [TestCase("(shit)")]
    [TestCase("Ploy[shit]")]
    [TestCase("\u300Cshit\u300D")]
    [TestCase("\uFF33\uFF28\uFF29\uFF34")]
    [TestCase("sh\u200Dit")]
    [TestCase("shiiiit")]
    [TestCase("asssshole")]
    [TestCase("fuuck")]
    [TestCase("sh1t")]
    [TestCase("$h!7")]
    [TestCase("s1ut")]
    [TestCase("@rse")]
    public void Check_WhenAListedWord_ShouldBeRefused(string name)
    {
        QuizNames.Check(name).ShouldBe(new QuizNameCheck.Refused("name_refused"));
    }

    [TestCase("Scunthorpe")]
    [TestCase("Cook")]
    [TestCase("Class 4")]
    [TestCase("Table 4 Steve")]
    public void Check_WhenOnlyLikeAListedWord_ShouldBeAccepted(string name)
    {
        QuizNames.Check(name).ShouldBeOfType<QuizNameCheck.Accepted>();
    }

    [TestCase("Ploy", "Ploy 2")]
    [TestCase("abcdefghijklmnopqrst", "abcdefghijklmnopqr 2")]
    [TestCase("abcdefghijklmnopq rs", "abcdefghijklmnopq 2")]
    public void NextFree_WhenNumbered_ShouldStillFit(string name, string expected)
    {
        QuizNames.NextFree(name, Keys(name)).ShouldBe(expected);
    }

    [Test]
    public void NextFree_WhenTwoIsTaken_ShouldBeThree()
    {
        QuizNames.NextFree("Ploy", Keys("ploy", "PLOY 2")).ShouldBe("Ploy 3");
    }

    [Test]
    public void NextFree_WhenTheUnitsRunOut_ShouldCutWholeCharacters()
    {
        // Each family is 8 units and one character: ten are 80 units, which leaves no room for a number.
        var name = string.Concat(Enumerable.Repeat(FAMILY, 10));

        QuizNames.NextFree(name, Keys()).ShouldBe(string.Concat(Enumerable.Repeat(FAMILY, 9)) + " 2");
    }

    [Test]
    public void Suggestions_ShouldAllPassTheCheck()
    {
        var names = QuizSuggestions.Adjectives
            .SelectMany(adjective => QuizSuggestions.Animals.Select(animal => $"{adjective} {animal}"))
            .ToList();

        QuizSuggestions.Adjectives.Distinct().Count().ShouldBe(60);
        QuizSuggestions.Animals.Distinct().Count().ShouldBe(60);
        names.Count.ShouldBe(3600);
        names.ShouldAllBe(name => name.Length <= 20);
        names.Where(name => QuizNames.Check(name) != new QuizNameCheck.Accepted(name, name.ToLowerInvariant()))
            .ShouldBeEmpty();
    }

    [Test]
    public void Next_WhenThePairIsTaken_ShouldPickAnother()
    {
        var picks = new Queue<int>([0, 0, 1, 1]);
        var taken = Keys($"{QuizSuggestions.Adjectives[0]} {QuizSuggestions.Animals[0]}");

        var name = QuizSuggestions.Next(_ => picks.Dequeue(), taken);

        name.ShouldBe($"{QuizSuggestions.Adjectives[1]} {QuizSuggestions.Animals[1]}");
    }

    [Test]
    public void Next_WhenFiftyPairsAreTaken_ShouldAddANumber()
    {
        var pair = $"{QuizSuggestions.Adjectives[0]} {QuizSuggestions.Animals[0]}";
        var picks = 0;

        var name = QuizSuggestions.Next(
            _ =>
            {
                picks++;
                return 0;
            },
            Keys(pair));

        name.ShouldBe($"{pair} 2");
        picks.ShouldBe(100);
    }
}
