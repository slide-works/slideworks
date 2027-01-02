using System.Globalization;
using System.Text;
using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The lines of a talk's CSV (SW-12 K7), over hand-made results and the sample talk.
[TestFixture]
public class ResultsCsvTests
{
    private const string HEADER = "slide,type,question,round,answer,count,value";

    [TestCaseSource(nameof(Kinds))]
    public void Write_WhenTalkHasEveryKind_ShouldWriteItsLines(Type kind, string[] expected)
    {
        var sample = Sample();
        var question = sample.First(q => q.Rounds.Any(r => r.Answers.GetType() == kind));
        var round = question.Rounds.First(r => r.Answers.GetType() == kind);

        var lines = Lines(question with { Rounds = [round] });

        lines.ShouldBe(expected);
    }

    [TestCase("=1+2", "'=1+2")]
    [TestCase("+1", "'+1")]
    [TestCase("-1", "'-1")]
    [TestCase("@SUM(1)", "'@SUM(1)")]
    [TestCase("\tx", "'\tx")]
    [TestCase("\rx", "\"'\rx\"")]
    public void Write_WhenAnAnswerStartsAFormula_ShouldMakeItHarmless(string typed, string cell)
    {
        var lines = Lines(Question(3, Round("openText", typed, 1, Texts(typed))));

        lines.ShouldBe([$"3,openText,{cell},1,{cell},1,"]);
    }

    [Test]
    public void Write_WhenRoundsDiffer_ShouldUseEachRoundsTypeAndQuestion()
    {
        var question = Question(
            4,
            Round("poll", "How big is a change?", 2, new RoundAnswers.Choices([new("Small", 2)])),
            Round("scales", "How big is too big?", 3, new RoundAnswers.Scales(1, 5, [new("200 lines", 2.5m)])) with { Number = 2 });

        var lines = Lines(question);

        lines.ShouldBe(["4,poll,How big is a change?,1,Small,2,", "4,scales,How big is too big?,2,200 lines,3,2.5"]);
    }

    [Test]
    public void Write_WhenTheCultureUsesCommas_ShouldKeepTheFullStop()
    {
        var culture = (CultureInfo)CultureInfo.InvariantCulture.Clone();
        culture.NumberFormat.NumberDecimalSeparator = ",";
        culture.NumberFormat.NegativeSign = "~";
        var before = CultureInfo.CurrentCulture;
        CultureInfo.CurrentCulture = culture;
        try
        {
            2.5m.ToString(CultureInfo.CurrentCulture).ShouldBe("2,5");

            var lines = Lines(Question(1,
                Round("scales", "Q", 2, new RoundAnswers.Scales(1, 5, [new("a", 2.5m), new("b", 4.0m)])),
                Round("guess", "G", 1, new RoundAnswers.Guess(-10, 0, [new(-10, 0, 1)], -5))));

            lines.ShouldBe(
            [
                "1,scales,Q,1,a,2,2.5", "1,scales,Q,1,b,2,4",
                "1,guess,G,1,'-10 to 0,1,", "1,guess,G,1,Middle guess,1,'-5",
            ]);
        }
        finally
        {
            CultureInfo.CurrentCulture = before;
        }
    }

    [Test]
    public void Write_WhenAnAnswerHasACommaAQuoteAndALineBreak_ShouldQuoteIt()
    {
        var bytes = ResultsCsv.Write(Talk(Question(2, Round("openText", "Q", 1, Texts("say \"hi\",\r\nthen\ngo")))));

        bytes.ShouldBe([0xEF, 0xBB, 0xBF, .. Encoding.UTF8.GetBytes(HEADER + "\r\n2,openText,Q,1,\"say \"\"hi\"\",\r\nthen\ngo\",1,\r\n")]);
    }

    [Test]
    public void Write_WhenTextIsThaiOrArabic_ShouldKeepItAsUtf8()
    {
        var bytes = ResultsCsv.Write(Talk(Question(2, Round("openText", "คำถาม", 2, Texts("แผนงานมีสามหัวข้อ", "مرحبا بالعالم")))));

        var text = new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes[3..]);
        text.ShouldBe(HEADER + "\r\n2,openText,คำถาม,1,แผนงานมีสามหัวข้อ,1,\r\n2,openText,คำถาม,1,مرحبا بالعالم,1,\r\n");
    }

    [Test]
    public void Write_WhenAQuizHasPlayers_ShouldHoldNoName()
    {
        var quiz = Sample().Single(q => q.Rounds[0].Answers is RoundAnswers.Quiz);
        var names = ((RoundAnswers.Quiz)quiz.Rounds[0].Answers).Places.Select(p => p.Name).ToList();
        names.ShouldBe(["Mei", "Arun", "Ploy"]);

        var text = Encoding.UTF8.GetString(ResultsCsv.Write(Talk(quiz)));

        text.ShouldContain("50 lines");
        foreach (var name in names)
        {
            text.ShouldNotContain(name);
        }
    }

    [Test]
    public void Write_WhenAQuestionHasNoText_ShouldLeaveItsCellEmpty()
    {
        var lines = Lines(Question(5, Round("poll", "", 1, new RoundAnswers.Choices([new("Yes", 1)]))));

        lines.ShouldBe(["5,poll,,1,Yes,1,"]);
    }

    [Test]
    public void Write_WhenTheVotesAreQuadratic_ShouldGiveTheTotal()
    {
        var points = new RoundAnswers.Points(PointsVoting.Quadratic, [new("Reviews", 4.5m, 9)]);

        var lines = Lines(Question(6, Round("points", "Q", 2, points)));

        lines.ShouldBe(["6,points,Q,1,Reviews,2,9"]);
    }

    [Test]
    public void Write_WhenTheSlideIsDeleted_ShouldLeaveTheSlideEmpty()
    {
        var lines = Lines(Question(null, Round("poll", "Q", 1, new RoundAnswers.Choices([new("Yes", 1)]))));

        lines.ShouldBe([",poll,Q,1,Yes,1,"]);
    }

    [Test]
    public void Write_WhenACloudHasFortyWords_ShouldWriteFortyLines()
    {
        var words = Enumerable.Range(1, 40).Select(n => new PollWord($"word {n}", 41 - n)).ToList();

        var lines = Lines(Question(1, Round("wordCloud", "Q", 40, new RoundAnswers.WordList(words, 40, 0))));

        lines.Length.ShouldBe(40);
        lines[39].ShouldBe("1,wordCloud,Q,1,word 40,1,");
    }

    [Test]
    public void Write_WhenNobodyAnswered_ShouldWriteZeroesAndNoTypedLines()
    {
        var lines = Lines(Question(1,
            Round("poll", "P", 0, new RoundAnswers.Choices([new("Yes", 0)])),
            Round("scales", "S", 0, new RoundAnswers.Scales(1, 5, [new("a", null)])),
            Round("guess", "G", 0, new RoundAnswers.Guess(0, 10, [new(0, 10, 0)], null)),
            Round("grid", "M", 0, new RoundAnswers.Grid(["l", "h"], ["l", "h"], [new("idea", null, null)])),
            Round("openText", "T", 0, Texts()),
            Round("wordCloud", "W", 0, new RoundAnswers.WordList([], 0, 0))));

        lines.ShouldBe(
        [
            "1,poll,P,1,Yes,0,",
            "1,scales,S,1,a,0,",
            "1,guess,G,1,0 to 10,0,",
            "1,guess,G,1,Middle guess,0,",
            "1,grid,M,1,idea,0,",
        ]);
    }

    private static IEnumerable<TestCaseData> Kinds()
    {
        yield return Case<RoundAnswers.Choices>(
            "3,poll,What slows your team down most?,1,Waiting for review,14,",
            "3,poll,What slows your team down most?,1,Big pull requests,11,",
            "3,poll,What slows your team down most?,1,Flaky tests,8,",
            "3,poll,What slows your team down most?,1,Unclear work,5,");
        yield return Case<RoundAnswers.Scales>(
            "4,scales,How big is too big?,2,A 200-line change,31,2.2",
            "4,scales,How big is too big?,2,A 600-line change,31,4.4");
        yield return Case<RoundAnswers.Ranking>(
            "9,ranking,What should we fix first?,1,Review wait,30,1.6",
            "9,ranking,What should we fix first?,1,Flaky tests,30,2.1",
            "9,ranking,What should we fix first?,1,Release steps,30,2.3");
        yield return Case<RoundAnswers.Points>(
            "14,points,Spend 100 points on next quarter,1,Faster reviews,29,44.8",
            "14,points,Spend 100 points on next quarter,1,Fewer flaky tests,29,34.5",
            "14,points,Spend 100 points on next quarter,1,Better docs,29,20.7");
        int[] bins = [0, 1, 2, 3, 2, 2, 3, 4, 4, 2, 2, 1, 2, 1, 1, 0, 1, 0, 0, 1];
        const string GUESS = "15,guess,How many lines was our median pull request?,1,";
        yield return Case<RoundAnswers.Guess>(
            [.. bins.Select((count, i) => $"{GUESS}{i * 25} to {(i + 1) * 25},{count},"), GUESS + "Middle guess,32,180"]);
        yield return Case<RoundAnswers.Grid>(
            ",grid,Place each idea by effort and payoff,1,Smaller changes,28,\"x 250, y 820\"",
            ",grid,Place each idea by effort and payoff,1,Review rota,28,\"x 380, y 610\"",
            ",grid,Place each idea by effort and payoff,1,Rewrite the build,28,\"x 880, y 540\"");
        yield return Case<RoundAnswers.Pin>(
            "16,pin,Where does work wait in this pipeline?,1,\"x 150, y 710\",3,",
            "16,pin,Where does work wait in this pipeline?,1,\"x 430, y 350\",12,",
            "16,pin,Where does work wait in this pipeline?,1,\"x 450, y 390\",9,",
            "16,pin,Where does work wait in this pipeline?,1,\"x 770, y 510\",6,");
        const string WORD = "5,wordCloud,One word for your last release,1,";
        yield return Case<RoundAnswers.WordList>(
            [.. new[] { "late,9", "stressful,7", "calm,6", "huge,5", "fine,4", "rushed,4", "boring,3", "friday,3", "rollback,2", "smooth,2" }
                .Select(word => $"{WORD}{word},")]);
        const string TEXT = "10,openText,What will you try on Monday?,1,";
        yield return Case<RoundAnswers.Texts>(
            TEXT + "Split the next one in two,1,",
            TEXT + "Ask for review before it is finished,1,",
            TEXT + "\"One change per pull request, even the boring ones\",1,",
            TEXT + "Turn off the flaky test and open a ticket for it,1,",
            TEXT + "Ship behind a flag,1,");
        yield return Case<RoundAnswers.Quiz>(
            "12,quiz,Which change is reviewed fastest?,1,50 lines,27,",
            "12,quiz,Which change is reviewed fastest?,1,500 lines,3,",
            "12,quiz,Which change is reviewed fastest?,1,\"5,000 lines\",1,",
            "12,quiz,A flag lets you ship unfinished work.,1,True,24,",
            "12,quiz,A flag lets you ship unfinished work.,1,False,6,");
        yield return Case<RoundAnswers.Asked>(
            "13,qa,Questions from the room,1,How small is too small?,14,",
            "13,qa,Questions from the room,1,What if the reviewer is in another time zone?,11,",
            "13,qa,Questions from the room,1,Does this work with a monorepo?,6,",
            "13,qa,Questions from the room,1,Who reviews the reviewer's own changes?,4,",
            "13,qa,Questions from the room,1,How do you split a database migration?,3,");
    }

    private static TestCaseData Case<T>(params string[] lines) where T : RoundAnswers
        => new TestCaseData(typeof(T), lines).SetArgDisplayNames(typeof(T).Name);

    // The questions of src/contracts/screens/talk-results.json, which has every kind.
    private static List<TalkQuestion> Sample()
    {
        var file = File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "talk-results.json"));
        using var sample = JsonDocument.Parse(file);
        return sample.RootElement.GetProperty("talk").GetProperty("questions").Deserialize<List<TalkQuestion>>(JsonSerializerOptions.Web)!;
    }

    private static string[] Lines(params TalkQuestion[] questions)
    {
        var lines = Encoding.UTF8.GetString(ResultsCsv.Write(Talk(questions))[3..]).Split("\r\n");
        lines[0].ShouldBe(HEADER);
        lines[^1].ShouldBeEmpty();
        return lines[1..^1];
    }

    private static TalkResults Talk(params TalkQuestion[] questions)
        => new("talk", DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch, 40, questions);

    private static TalkQuestion Question(int? slide, params TalkRound[] rounds)
        => new("question", false, slide, null, slide == null, false, rounds);

    private static TalkRound Round(string type, string question, int answered, RoundAnswers answers)
        => new("round", 1, type, question, false, answered, answers);

    private static RoundAnswers.Texts Texts(params string[] texts)
        => new([.. texts.Select((text, i) => new TalkAnswer(i + 1, text))], texts.Length, 0);
}
