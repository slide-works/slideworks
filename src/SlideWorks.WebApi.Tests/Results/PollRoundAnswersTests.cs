using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// What a round of each type says on the results (SW-12 K2), open and closed, as the JSON the page and the tool get.
[TestFixture]
public class PollRoundAnswersTests : PollTestFixture
{
    private static readonly string QUADRATIC = JsonSerializer.Serialize(new { question = "Where?", options = new[] { "Speed", "Tests", "Docs" }, voting = "quadratic" });

    // Each of the seven, with two or three answers: the layout ("poll" for choices), the answers' values and the JSON.
    private static IEnumerable<TestCaseData> Types()
    {
        // 100 and 120 are in the fifth bar, 380 in the sixteenth.
        var counts = new Dictionary<int, int> { [4] = 2, [15] = 1 };
        var bins = string.Join(",", Enumerable.Range(0, 20).Select(i => $$"""{"from":{{i * 25}},"to":{{(i + 1) * 25}},"count":{{counts.GetValueOrDefault(i)}}}"""));
        var types = new (string Layout, int[][] Answers, string Json)[]
        {
            // Several picks: the counts add up to more than answered.
            ("poll", [[0, 1], [1]], """{"kind":"choices","options":[{"text":"A","count":1},{"text":"B","count":2},{"text":"C","count":0}]}"""),
            (ScalesQuestion.LAYOUT, [[4, 2], [5, 2]], """{"kind":"scales","min":1,"max":5,"rows":[{"text":"We know who our users are","average":4.5},{"text":"We talk about what went wrong","average":2}]}"""),
            (RankingQuestion.LAYOUT, [[1, 0, 2], [1, 2, 0]], """{"kind":"ranking","find":"average","rows":[{"text":"Flaky tests","average":1},{"text":"Slow builds","average":2.5},{"text":"Old docs","average":2.5}]}"""),
            (PointsQuestion.LAYOUT, [[10, 60, 30], [0, 80, 20]], """{"kind":"points","voting":"points","rows":[{"text":"Tests","average":70,"total":140},{"text":"Docs","average":25,"total":50},{"text":"Speed","average":5,"total":10}]}"""),
            (GridQuestion.LAYOUT, [[100, 900, 700, 300], [200, 800, 900, 100]], """{"kind":"grid","x":["Easy","Hard"],"y":["Small gain","Big gain"],"items":[{"text":"Faster builds","x":150,"y":850},{"text":"New docs","x":800,"y":200}]}"""),
            (GuessQuestion.LAYOUT, [[100], [120], [380]], $$"""{"kind":"guess","lowest":0,"highest":500,"bins":[{{bins}}],"middle":120}"""),
            (PinQuestion.LAYOUT, [[100, 100], [110, 110], [900, 900]], """{"kind":"pin","image":"office-plan","alt":"A floor plan of an office","dots":[[110,110,2],[910,910,1]],"busiest":{"region":"topLeft","count":2}}"""),
        };
        return from type in types
               from closed in new[] { true, false }
               select new TestCaseData(type.Layout, closed, type.Answers, type.Json).SetArgDisplayNames(type.Layout, closed ? "closed" : "open");
    }

    [TestCaseSource(nameof(Types))]
    public async Task Answers_WhenRoundIsOfAType_ShouldHaveItsShape(string layout, bool closed, int[][] answers, string json)
    {
        var read = layout == "poll" ? await PollAsync(closed, answers) : (await QuestionAsync(layout, null, closed, answers)).Read;

        (read.Type, read.Open, read.Answered).ShouldBe((layout, !closed, answers.Length));
        Json(read).ShouldBe(json);
    }

    // "Slow builds" is first on most phones, so it wins the run-off. "Flaky tests" has the better average place.
    [Test]
    public async Task Answers_WhenARankingSeeksAWinner_ShouldGiveTheRunOffsOrder()
    {
        var slots = JsonSerializer.Serialize(new { question = "What first?", items = new[] { "Slow builds", "Flaky tests", "Old docs" }, find = "winner" });

        var (read, _) = await QuestionAsync(RankingQuestion.LAYOUT, slots, true, [0, 1, 2], [0, 1, 2], [0, 1, 2], [1, 2, 0], [1, 2, 0]);

        Json(read).ShouldBe("""{"kind":"ranking","find":"winner","rows":[{"text":"Slow builds","average":1.8},{"text":"Flaky tests","average":1.6},{"text":"Old docs","average":2.6}]}""");
    }

    [Test]
    public async Task Answers_WhenPointsAreQuadraticVotes_ShouldSaySo()
    {
        var (read, _) = await QuestionAsync(PointsQuestion.LAYOUT, QUADRATIC, true, [1, 3, 0]);

        Json(read).ShouldBe("""{"kind":"points","voting":"quadratic","rows":[{"text":"Tests","average":3,"total":3},{"text":"Speed","average":1,"total":1},{"text":"Docs","average":0,"total":0}]}""");
    }

    [Test]
    public async Task Answers_WhenNobodyAnsweredARankingOrPoints_ShouldGiveEveryRowAsWritten()
    {
        var (ranking, _) = await QuestionAsync(RankingQuestion.LAYOUT, null, true);
        var (points, _) = await QuestionAsync(PointsQuestion.LAYOUT, null, true);
        var (scales, _) = await QuestionAsync(ScalesQuestion.LAYOUT, null, true);

        ranking.Answered.ShouldBe(0);
        ranking.Answers.ShouldBeOfType<RoundAnswers.Ranking>().Rows.Select(r => (r.Text, r.Average))
            .ShouldBe([("Slow builds", null), ("Flaky tests", null), ("Old docs", null)]);
        points.Answers.ShouldBeOfType<RoundAnswers.Points>().Rows.Select(r => (r.Text, r.Average, r.Total))
            .ShouldBe([("Speed", null, 0), ("Tests", null, 0), ("Docs", null, 0)]);
        scales.Answers.ShouldBeOfType<RoundAnswers.Scales>().Rows.Select(r => r.Average).ShouldBe([null, null]);
    }

    [Test]
    public async Task Answers_WhenTheSlideIsNoLongerThatType_ShouldHaveNoLabelsOrAlt()
    {
        var (_, grid) = await QuestionAsync(GridQuestion.LAYOUT, null, true, [100, 900, 700, 300]);
        var (_, pin) = await QuestionAsync(PinQuestion.LAYOUT, null, true, [100, 100]);
        await Rows.LayoutAsync(grid.Slide.SlideId, "poll", """{"question":"Now a poll?","options":["Yes","No"]}""");
        await Rows.LayoutAsync(pin.Slide.SlideId, "poll", """{"question":"Now a poll?","options":["Yes","No"]}""");

        var gridNow = await ReadAsync(grid.Slide.DeckId, grid.Slide.SessionId, null);
        var pinNow = await ReadAsync(pin.Slide.DeckId, pin.Slide.SessionId, null);

        var axes = gridNow.Answers.ShouldBeOfType<RoundAnswers.Grid>();
        axes.X.ShouldBe(["", ""]);
        axes.Y.ShouldBe(["", ""]);
        pinNow.Answers.ShouldBeOfType<RoundAnswers.Pin>().Alt.ShouldBe("");
    }

    private async Task<TalkRound> PollAsync(bool closed, int[][] answers)
    {
        var poll = await SeedPollAsync(options: ["A", "B", "C"]);
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Pick = PollPick.Any });
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        for (var i = 0; i < answers.Length; i++)
        {
            await Rows.AnswerAsync(round.Id, $"guest-{i}", answers[i]);
        }
        return await ReadAsync(poll.DeckId, poll.SessionId, closed ? round.Id : null);
    }

    private async Task<(TalkRound Read, SeededQuestion Question)> QuestionAsync(string layout, string? slots, bool closed, params int[][] answers)
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, layout, slots);
        for (var i = 0; i < answers.Length; i++)
        {
            await Rows.ValuesAsync(question.Round.Id, $"guest-{i}", answers[i]);
        }
        return (await ReadAsync(question.Slide.DeckId, question.Slide.SessionId, closed ? question.Round.Id : null), question);
    }

    // Closes the round first when one is given, then reads the talk's one round.
    private async Task<TalkRound> ReadAsync(string deckId, Guid sessionId, Guid? close)
    {
        if (close is { } roundId)
        {
            await Rows.CloseAsync(roundId, joinedAtClose: 3);
        }
        await using var scope = Factory.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var slides = await services.GetRequiredService<ResultSlides>().ReadAsync(deckId);
        var forms = await services.GetRequiredService<PollForms>().ReadAsync(sessionId, CancellationToken.None);
        var items = await services.GetRequiredService<IPollTalkResults>()
            .ReadAsync(new ResultTalk(deckId, sessionId, true, slides, forms), 5, CancellationToken.None);
        return items.Single().Rounds.Single().Round;
    }

    private static string Json(TalkRound round) => JsonSerializer.Serialize(round.Answers, JsonSerializerOptions.Web);
}
