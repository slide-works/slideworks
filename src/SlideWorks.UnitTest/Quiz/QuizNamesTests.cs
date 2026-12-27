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

    // Unicode's Default_Ignorable_Code_Point list, by range.
    [Test]
    public void Check_WhenDefaultIgnorable_ShouldRemoveIt()
    {
        (int From, int To)[] ranges =
        [
            (0x00AD, 0x00AD), (0x034F, 0x034F), (0x061C, 0x061C), (0x115F, 0x1160), (0x17B4, 0x17B5), (0x180B, 0x180F),
            (0x200B, 0x200F), (0x202A, 0x202E), (0x2060, 0x206F), (0x3164, 0x3164), (0xFE00, 0xFE0F), (0xFEFF, 0xFEFF),
            (0xFFA0, 0xFFA0), (0xFFF0, 0xFFF8), (0x1BCA0, 0x1BCA3), (0x1D173, 0x1D17A), (0xE0000, 0xE0FFF),
        ];
        var characters = ranges.SelectMany(range => Enumerable.Range(range.From, range.To - range.From + 1))
            .Select(char.ConvertFromUtf32)
            .ToList();

        characters.Count.ShouldBe(4174);
        characters.Where(c => QuizNames.Check(c) != new QuizNameCheck.Refused("name_required")).ShouldBeEmpty();
        characters.Where(c => QuizNames.KeyOf("Ploy" + c) != "ploy").ShouldBeEmpty();
    }

    [TestCase("\uFE0F\u200DPloy", "Ploy", TestName = "Check_WhenAJoinerFollowsADroppedSelector_ShouldDropIt(at the start)")]
    [TestCase("P \uFE0F\u200Dloy", "P loy", TestName = "Check_WhenAJoinerFollowsADroppedSelector_ShouldDropIt(after a space)")]
    public void Check_WhenAJoinerFollowsADroppedSelector_ShouldDropIt(string typed, string name)
    {
        QuizNames.Check(typed).ShouldBeOfType<QuizNameCheck.Accepted>().Name.ToCharArray().ShouldBe(name.ToCharArray());
    }

    [Test]
    public void Check_WhenAJoinerFollowsAKeptSelector_ShouldKeepBoth()
    {
        // A white flag with a selector, joined to a rainbow.
        const string flag = "\U0001F3F3\uFE0F\u200D\U0001F308";

        QuizNames.Check(flag).ShouldBeOfType<QuizNameCheck.Accepted>().Name.Length.ShouldBe(flag.Length);
    }

    [TestCase("abcdefghijklm cockle", "abcdefghijklm coc 2")]
    [TestCase("abcdefghijklm pissed", "abcdefghijklm pis 2")]
    public void NextFree_WhenTheCutLeavesAListedWord_ShouldCutFurther(string name, string expected)
    {
        var next = QuizNames.NextFree(name, Keys(name));

        next.ShouldBe(expected);
        QuizNames.Check(next).ShouldBeOfType<QuizNameCheck.Accepted>();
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
    [TestCase("sh1t!")]
    [TestCase("$hit!")]
    [TestCase("5hit!")]
    [TestCase("b1tch!!")]
    [TestCase("(sh1t!)")]
    [TestCase("sh1t|")]
    [TestCase("pis$!")]
    [TestCase("bullshiit")]
    [TestCase("asshoole")]
    [TestCase("piiss")]
    [TestCase("shittyy")]
    [TestCase("bullsh11t")]
    public void Check_WhenAListedWord_ShouldBeRefused(string name)
    {
        QuizNames.Check(name).ShouldBe(new QuizNameCheck.Refused("name_refused"));
    }

    [TestCase("Scunthorpe")]
    [TestCase("Cook")]
    [TestCase("Class 4")]
    [TestCase("Table 4 Steve")]
    [TestCase("Shiite")]
    [TestCase("Pis")]
    [TestCase("Ashole")]
    [TestCase("Shity")]
    [TestCase("Coocoo")]
    [TestCase("Annabelle")]
    [TestCase("Yay!")]
    [TestCase("Matt!!")]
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

    // The non-joiner belongs to the letter before it, so the cut leaves it at the end.
    [Test]
    public void NextFree_WhenTheCutLeavesAJoinerAtTheEnd_ShouldRemoveIt()
    {
        const string name = "abcdefghijklmnopqr\u200Cs";

        var next = QuizNames.NextFree(name, Keys(name));

        next.ShouldBe("abcdefghijklmnopqr 2");
    }

    [Test]
    public void Check_WhenTheFlagsOfEnglandScotlandAndWales_ShouldKeepThemApart()
    {
        string[] flags = [Flag("gbeng"), Flag("gbsct"), Flag("gbwls"), "\U0001F3F4"];

        var accepted = flags.Select(flag => QuizNames.Check(flag).ShouldBeOfType<QuizNameCheck.Accepted>()).ToList();

        accepted.Select(a => a.Name).ShouldBe(flags);
        accepted.Select(a => a.Key).Distinct().Count().ShouldBe(flags.Length);
    }

    [Test]
    public void Check_WhenTagCharactersFollowNoBlackFlag_ShouldRemoveThem()
    {
        QuizNames.Check("Pl\U000E0067oy\U000E007F").ShouldBe(new QuizNameCheck.Accepted("Ploy", "ploy"));
    }

    private static string Flag(string region)
        => "\U0001F3F4" + string.Concat(region.Select(letter => char.ConvertFromUtf32(0xE0000 + letter))) + "\U000E007F";
}
