using SlideWorks.LoadTest;

namespace SlideWorks.UnitTest.LoadTest;

[TestFixture]
public class LoadOptionsTests
{
    [Test]
    public void Parse_WhenOnlyCode_ShouldBePollWithDefaults()
    {
        var options = LoadOptions.Parse(["--code", " 123456 "]);

        options.Code.ShouldBe("123456");
        options.Scenario.ShouldBe("poll");
        options.Voters.ShouldBe(100);
        options.Seconds.ShouldBe(10);
        options.ResultsTimeoutSeconds.ShouldBe(10);
        options.NoResults.ShouldBeFalse();
        options.Url.ShouldBe(new Uri("http://localhost:5510"));
        options.HubUrls.ShouldBe([new Uri("http://localhost:5510")]);
    }

    [Test]
    public void Parse_WhenSeedIsMissing_ShouldBeOne()
    {
        LoadOptions.Parse(["--code", "1"]).Seed.ShouldBe(1);
    }

    [Test]
    public void Parse_WhenSeedIsGiven_ShouldReadIt()
    {
        LoadOptions.Parse(["--code", "1", "--seed", "42"]).Seed.ShouldBe(42);
    }

    [Test]
    public void Parse_WhenQaWithGuestsQuestionsAndNoResults_ShouldReadThem()
    {
        var options = LoadOptions.Parse(["--code", "1", "--scenario", "qa", "--guests", "20", "--questions", "0", "--seconds", "5", "--no-results"]);

        options.Scenario.ShouldBe("qa");
        options.Voters.ShouldBe(20);
        options.Questions.ShouldBe(0);
        options.Seconds.ShouldBe(5);
        options.NoResults.ShouldBeTrue();
    }

    [Test]
    public void Parse_WhenQaWithoutQuestions_ShouldAskFive()
    {
        LoadOptions.Parse(["--code", "1", "--scenario", "qa"]).Questions.ShouldBe(5);
    }

    [Test]
    public void Parse_WhenLanguagesAreGiven_ShouldReadThemInOrder()
    {
        LoadOptions.Parse(["--code", "1", "--languages", "en, th,ja"]).Languages.ShouldBe(["en", "th", "ja"]);
    }

    [Test]
    public void Parse_WhenLanguagesAreMissing_ShouldBeEmpty()
    {
        LoadOptions.Parse(["--code", "1"]).Languages.ShouldBeEmpty();
    }

    [TestCase("--code 1 --scenario bogus")]
    [TestCase("--code 1 --scenario QA")]
    [TestCase("--code 1 --scenario qa --pick 1")]
    [TestCase("--code 1 --scenario qa --owner-cookie a --deck d --slide 2")]
    [TestCase("--code 1 --scenario qa --close-at 3")]
    [TestCase("--code 1 --scenario qa --seed 3")]
    [TestCase("--code 1 --seed abc")]
    [TestCase("--code 1 --questions 3")]
    [TestCase("--code 1 --scenario qa --questions -1")]
    [TestCase("--code 1 --scenario qa --questions abc")]
    [TestCase("--code 1 --scenario qa --questions 1.5")]
    [TestCase("--code 1 --guests 0")]
    [TestCase("--code 1 --voters 5 --guests 5")]
    [TestCase("--code 1 --guests")]
    [TestCase("--voters 5")]
    [TestCase("--code 1 --seconds 0")]
    [TestCase("--code 1 --url ftp://x")]
    [TestCase("--code 1 --nonsense 1")]
    [TestCase("--code 1 --owner-cookie a")]
    public void Parse_WhenOptionsAreBad_ShouldThrowArgumentException(string line)
    {
        Should.Throw<ArgumentException>(() => LoadOptions.Parse(line.Split(' ')));
    }

    [TestCase("--code 1 --languages en,,ja")]
    [TestCase("--code 1 --languages en,th,en")]
    [TestCase("--code 1 --languages")]
    public void Parse_WhenLanguagesAreBad_ShouldSayLanguagesMustBeAListOfCodesEachGivenOnce(string line)
    {
        var thrown = Should.Throw<ArgumentException>(() => LoadOptions.Parse(line.Split(' ')));

        thrown.Message.ShouldBe("--languages must be a comma-separated list of language codes, each given once.");
    }

    [Test]
    public void Parse_WhenLastIsGiven_ShouldMakeItTheAnswerWindow()
    {
        var options = LoadOptions.Parse(["--code", "1", "--last", "5"]);

        options.Last.ShouldBe(5);
        options.Seconds.ShouldBe(5);
    }

    [Test]
    public void Parse_WhenLastIsMissing_ShouldLeaveTheRunAsItWas()
    {
        LoadOptions.Parse(["--code", "1"]).Last.ShouldBeNull();
    }

    [TestCase("--code 1 --last 0", "--last must be")]
    [TestCase("--code 1 --last 5 --seconds 30", "--last and --seconds")]
    [TestCase("--code 1 --last 5 --owner-cookie c --deck d --slide 2 --close-at 3", "--last and --close-at")]
    [TestCase("--code 1 --last 5 --owner-cookie c --deck d --slide 2 --then close", "--last and --then")]
    [TestCase("--code 1 --scenario qa --last 5", "--last is not an option")]
    public void Parse_WhenLastCannotBeUsed_ShouldSayWhy(string line, string message)
    {
        Should.Throw<ArgumentException>(() => LoadOptions.Parse(line.Split(' '))).Message.ShouldStartWith(message);
    }

    private static readonly string[] PRESENTER = ["--code", "1", "--owner-cookie", "c", "--deck", "d", "--slide", "2"];

    [Test]
    public void Parse_WhenNoScreensOrActions_ShouldLeaveTheRunAsItWas()
    {
        var options = LoadOptions.Parse(PRESENTER);

        options.Screens.ShouldBe(0);
        options.SlowScreenKbit.ShouldBeNull();
        options.Then.ShouldBeEmpty();
        options.Rounds.ShouldBe(1);
        options.HostStats.ShouldBeNull();
        options.SettleSeconds.ShouldBe(2);
    }

    [TestCase("0", 0)]
    [TestCase("0.5", 0.5)]
    public void Parse_WhenSettleIsGiven_ShouldReadIt(string value, double seconds)
    {
        LoadOptions.Parse([.. PRESENTER, "--settle", value]).SettleSeconds.ShouldBe(seconds);
    }

    [Test]
    public void Parse_WhenScreensAndActionsAreGiven_ShouldReadThem()
    {
        var options = LoadOptions.Parse([.. PRESENTER, "--screens", "2", "--slow-screen", "1000", "--then", "reveal, close,answer", "--rounds", "5", "--host-stats", "stats.log"]);

        options.Screens.ShouldBe(2);
        options.SlowScreenKbit.ShouldBe(1000);
        options.Then.ShouldBe(["reveal", "close", "answer"]);
        options.Rounds.ShouldBe(5);
        options.HostStats.ShouldBe("stats.log");
    }

    [TestCase("--then", "close,close")]
    [TestCase("--then", "open")]
    [TestCase("--rounds", "2")]
    [TestCase("--slow-screen", "0")]
    [TestCase("--settle", "-1")]
    public void Parse_WhenAPresenterOptionIsWrong_ShouldRefuseIt(string name, string value)
    {
        Should.Throw<ArgumentException>(() => LoadOptions.Parse([.. PRESENTER, name, value])).Message.ShouldStartWith(name);
    }

    [TestCase("--screens", "1")]
    [TestCase("--then", "close")]
    public void Parse_WhenThereIsNoPresenter_ShouldRefuseItsOptions(string name, string value)
    {
        Should.Throw<ArgumentException>(() => LoadOptions.Parse(["--code", "1", name, value])).Message.ShouldStartWith($"{name} needs");
    }

    [Test]
    public void Parse_WhenThenComesWithCloseAt_ShouldRefuseIt()
    {
        Should.Throw<ArgumentException>(() => LoadOptions.Parse([.. PRESENTER, "--then", "close", "--close-at", "5"])).Message.ShouldContain("--close-at");
    }

    [TestCase("yesNo")]
    [TestCase("yesNoNotSure")]
    [TestCase("agree")]
    [TestCase("rating")]
    [TestCase("abcd")]
    public void Parse_WhenQuickIsGiven_ShouldReadThePreset(string preset)
    {
        LoadOptions.Parse([.. PRESENTER, "--quick", preset]).Quick.ShouldBe(preset);
    }

    [Test]
    public void Parse_WhenQuickIsNumberWithNoResults_ShouldReadIt()
    {
        LoadOptions.Parse([.. PRESENTER, "--quick", "number", "--no-results"]).Quick.ShouldBe("number");
    }

    [Test]
    public void Parse_WhenQuickIsMissing_ShouldAnswerTheOpenPoll()
    {
        LoadOptions.Parse(PRESENTER).Quick.ShouldBeNull();
    }

    [TestCase("yesNo", "1")]
    [TestCase("agree", "4")]
    [TestCase("rating", "random")]
    public void Parse_WhenQuickTakesThePick_ShouldReadIt(string preset, string pick)
    {
        LoadOptions.Parse([.. PRESENTER, "--quick", preset, "--pick", pick]).Pick.ShouldBe(pick);
    }

    [TestCase("--quick maybe", "--quick must be one of")]
    [TestCase("--quick number", "--quick number needs --no-results")]
    [TestCase("--quick rating --pick 1", "--pick and --quick rating")]
    [TestCase("--quick number --no-results --pick 1", "--pick and --quick number")]
    [TestCase("--quick yesNo --pick 2", "--quick yesNo takes one --pick from 0 to 1.")]
    [TestCase("--quick yesNoNotSure --pick 3", "--quick yesNoNotSure takes one --pick from 0 to 2.")]
    [TestCase("--quick abcd --pick 4", "--quick abcd takes one --pick from 0 to 3.")]
    [TestCase("--quick agree --pick 5", "--quick agree takes one --pick from 0 to 4.")]
    [TestCase("--quick agree --pick 0,1", "--quick agree takes one --pick")]
    [TestCase("--quick yesNo --close-at 3", "--quick and --close-at")]
    [TestCase("--quick yesNo --then close", "--quick and --then")]
    [TestCase("--quick yesNo --last 5", "--quick and --last")]
    public void Parse_WhenQuickCannotBeUsed_ShouldSayWhy(string options, string message)
    {
        Should.Throw<ArgumentException>(() => LoadOptions.Parse([.. PRESENTER, .. options.Split(' ')])).Message.ShouldStartWith(message);
    }

    [Test]
    public void Parse_WhenQuickHasNoPresenter_ShouldRefuseIt()
    {
        Should.Throw<ArgumentException>(() => LoadOptions.Parse(["--code", "1", "--quick", "yesNo"])).Message.ShouldStartWith("--quick needs");
    }

    [Test]
    public void Parse_WhenQuickComesWithQa_ShouldRefuseIt()
    {
        Should.Throw<ArgumentException>(() => LoadOptions.Parse(["--code", "1", "--scenario", "qa", "--quick", "yesNo"])).Message.ShouldStartWith("--quick is not an option");
    }
}
