using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// Answers, counting, rounds, screens and print of a question together (SW-10 C2 to C5, C10), with nothing faked between
// them: the slide is added with add_slide, the presenter moves over the hub through the real registry, guests answer on
// the phone's route, and every reader is a route or a tool. So the fixture swaps no service (unlike PollTestFixture).
// Every expected number is worked out by hand beside its ballots.
[TestFixture]
[CancelAfter(120000)]
public class QuestionPairTests : ApiTestFixture
{
    [SetUp]
    public void NewMinute() => Clock.Advance(TimeSpan.FromMinutes(2));

    private static IEnumerable<TestCaseData> Types()
    {
        // A scale from 0, so counts that start at 1 would sit one step off.
        // Statement 1: 2+2+2+3 = 9, 9/4 = 2.25, shown 2.3 (half to even would give 2.2). Steps 0..4: none, none, three, one, none.
        // Statement 2: 3+4+4+4 = 15, 15/4 = 3.75, shown 3.8 (cut off would give 3.7). Steps: 0, 0, 0, one, three.
        yield return Case(
            "Scales",
            "scales",
            new { question = "How true is this?", statements = new[] { "We know our users", "We ship small" }, min = 0, max = 4 },
            [[2, 3], [2, 4], [2, 4], [3, 4]],
            """{"type":"scales","rows":[{"average":2.3,"counts":[0,0,3,1,0]},{"average":3.8,"counts":[0,0,0,1,3]}]}""",
            room: [2.3m, 3.8m],
            settings: """{"min":0,"max":4}""");

        // Ballots are item positions, first choice first. Places per ballot, and their sum over 4:
        // item 0: 3,3,3,4 = 13, 3.25 shown 3.3    item 1: 2,2,2,3 = 9, 2.25 shown 2.3
        // item 2: 1,1,1,2 = 5, 1.25 shown 1.3     item 3: 4,4,4,1 = 13, 3.3, level with item 0, which was written first.
        // So the order is 2, 1, 0, 3, and a phone gets each item's place in it.
        yield return Case(
            "RankingByAveragePlace",
            "ranking",
            new { question = "What should we fix first?", items = new[] { "Slow builds", "Flaky tests", "Old docs", "Long reviews" } },
            [[2, 1, 0, 3], [2, 1, 0, 3], [2, 1, 0, 3], [3, 2, 1, 0]],
            """{"type":"ranking","rows":[{"average":3.3},{"average":2.3},{"average":1.3},{"average":3.3}],"order":[2,1,0,3],"runoff":null}""",
            room: [3, 2, 1, 4],
            settings: """{"find":"order"}""");

        // Places per ballot, and their sum over 4:
        // item 0: 1,1,3,4 = 9, 2.25 shown 2.3    item 1: 2,2,2,2 = 8, 2
        // item 2: 3,3,1,1 = 8, 2                 item 3: 4,4,4,3 = 15, 3.75 shown 3.8
        // By average place the order would be 1, 2, 0, 3.
        // Count 1, first choices: item 0 two, item 2 two, items 1 and 3 none. No majority of 4, so those two go together.
        // Count 2: two each. The worse average place goes: item 0 (9 against 8). Dropping the one written later instead
        // would drop item 2 and make item 0 the winner.
        // Count 3: item 2 has all four. Order: the winner, then those out, latest first, and the two that went together by
        // average place: 2, 0, 1, 3.
        yield return Case(
            "RankingRunOff",
            "ranking",
            new { question = "Which one first?", items = new[] { "Slow builds", "Flaky tests", "Old docs", "Long reviews" }, find = "winner" },
            [[0, 1, 2, 3], [0, 1, 2, 3], [2, 1, 0, 3], [2, 1, 3, 0]],
            """{"type":"ranking","rows":[{"average":2.3},{"average":2},{"average":2},{"average":3.8}],"order":[2,0,1,3],"runoff":{"counts":[{"votes":[2,0,2,0],"out":[1,3]},{"votes":[2,null,2,null],"out":[0]},{"votes":[null,null,4,null],"out":[]}],"winner":2,"tie":true}}""",
            room: [2, 3, 1, 4],
            settings: """{"find":"winner"}""");

        // Each ballot adds up to 100. Totals, then over 4:
        // option 0: 25+20+20+20 = 85, 21.25 shown 21.3    option 1: 35+30+40+30 = 135, 33.75 shown 33.8
        // option 2: 30+35+30+40 = 135, 33.8               option 3: 10+15+10+10 = 45, 11.25 shown 11.3
        // Equal totals keep written order: 1, 2, 0, 3. A phone gets the averages.
        yield return Case(
            "Points",
            "points",
            new { question = "Where should the next month go?", options = new[] { "Speed", "Tests", "Docs", "Hiring" } },
            [[25, 35, 30, 10], [20, 30, 35, 15], [20, 40, 30, 10], [20, 30, 40, 10]],
            """{"type":"points","rows":[{"average":21.3,"total":85},{"average":33.8,"total":135},{"average":33.8,"total":135},{"average":11.3,"total":45}],"order":[1,2,0,3]}""",
            room: [21.3m, 33.8m, 33.8m, 11.3m],
            settings: """{"voting":"points"}""");

        // Votes, not points: a ballot costs the squares. 81+16+1 = 98 (2 left), 100, 9+9+9 = 27 (73 left), 1 (99 left).
        // Votes per option: 9+0+3+1 = 13, 3.25 shown 3.3. 4+10+3+0 = 17, 4.25 shown 4.3. 1+0+3+0 = 4, 1.
        // Most votes first: 1, 0, 2. A phone gets the totals, not the averages.
        yield return Case(
            "QuadraticVotes",
            "points",
            new { question = "What matters most?", options = new[] { "Speed", "Tests", "Docs" }, voting = "quadratic" },
            [[9, 4, 1], [0, 10, 0], [3, 3, 3], [1, 0, 0]],
            """{"type":"points","rows":[{"average":3.3,"total":13},{"average":4.3,"total":17},{"average":1,"total":4}],"order":[1,0,2]}""",
            room: [13, 17, 4],
            settings: """{"voting":"quadratic"}""");

        // x, y per idea, 0 to 1000. Idea 1: x 100+200+200+302 = 802, 200.5, a whole number half away from zero: 201
        // (half to even would give 200). y 900+800+800+702 = 3202, 800.5: 801. Idea 2: x 3002/4 = 750.5: 751, y 602/4 =
        // 150.5: 151. A dot is the middle of its cell of 20: 100 is in the cell shown as 110, 302 as 310, 802 as 810.
        // Live results, so an open round has its dots. A phone gets no number, and an agent no dots.
        yield return Case(
            "Grid",
            "grid",
            new { question = "Which are worth doing?", items = new[] { "Faster tests", "Dark mode" }, x = new[] { "Easy", "Hard" }, y = new[] { "Small gain", "Big gain" } },
            [[100, 900, 700, 100], [200, 800, 700, 100], [200, 800, 800, 200], [302, 702, 802, 202]],
            """{"type":"grid","rows":[{"x":201,"y":801},{"x":751,"y":151}],"dots":[[0,110,910,1],[0,210,810,2],[0,310,710,1],[1,710,110,2],[1,810,210,2]]}""",
            room: null,
            settings: """{"items":2}""",
            poll: new { results = "live" },
            agentResults: """{"type":"grid","rows":[{"x":201,"y":801},{"x":751,"y":151}],"dots":[]}""");

        // 0 to 10 is 11 whole numbers, so a bin each. The middle of 2, 4, 5, 9 is 4.5, rounded half up: 5. The real
        // number, 7, is not shown, so print has none.
        yield return Case(
            "Guess",
            "guess",
            new { question = "How many did we ship?", lowest = 0, highest = 10 },
            [[9], [2], [5], [4]],
            """{"type":"guess","bins":[{"from":0,"to":0,"count":0},{"from":1,"to":1,"count":0},{"from":2,"to":2,"count":1},{"from":3,"to":3,"count":0},{"from":4,"to":4,"count":1},{"from":5,"to":5,"count":1},{"from":6,"to":6,"count":0},{"from":7,"to":7,"count":0},{"from":8,"to":8,"count":0},{"from":9,"to":9,"count":1},{"from":10,"to":10,"count":0}],"middle":5}""",
            room: null,
            settings: """{"lowest":0,"highest":10}""",
            poll: new { results = "live", answer = 7 });

        // x from the left and y from the top. Two pins share the cell shown as 910, 110. Three of the four are in the
        // top right ninth. The picture's id is the run's own, written here as {image}.
        yield return Case(
            "Pin",
            "pin",
            new { question = "Where does the office need work?" },
            [[900, 100], [905, 105], [910, 90], [50, 950]],
            """{"type":"pin","dots":[[50,950,1],[910,90,1],[910,110,2]],"busiest":{"region":"topRight","count":3}}""",
            room: null,
            settings: """{"image":"{image}"}""",
            poll: new { results = "live" });
    }

    [TestCaseSource(nameof(Types))]
    public async Task Answers_WhenTwoGuestsSend_ShouldReachEveryReader(string layout, string slots, int[][] ballots, Expected expected)
    {
        var (results, room, settings) = (expected.Results, expected.Room, expected.Settings);
        var (poll, agentResults) = (expected.Poll, expected.AgentResults ?? expected.Results);
        await using var talk = await StartAsync(layout, slots, poll);
        settings = settings.Replace("{image}", talk.Image);
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);
        var guests = await talk.AnswerAsync(ballots);

        await ShouldAllReadAsync("open");

        await talk.PressAsync("close");

        await ShouldAllReadAsync("closed");
        var stored = (await talk.Question.RoundsAsync()).ShouldHaveSingleItem().Final.ShouldNotBeNull();
        stored.Answered.ShouldBe(ballots.Length);
        JsonSerializer.Serialize(stored.Results, JsonSerializerOptions.Web).ShouldBe(results);

        // The presenter's view, each guest's view, get_poll_results and print.
        async Task ShouldAllReadAsync(string phase)
        {
            var presenter = await talk.PresenterViewAsync();
            presenter.GetProperty("phase").GetString().ShouldBe(phase);
            presenter.GetProperty("answered").GetInt32().ShouldBe(ballots.Length);
            presenter.GetProperty("results").GetRawText().ShouldBe(results);

            for (var i = 0; i < guests.Count; i++)
            {
                var view = await talk.GuestViewAsync(guests[i]);
                view.GetProperty("activity").GetProperty("phase").GetString().ShouldBe(phase);
                Numbers(view.GetProperty("mine").GetProperty("values")).ShouldBe(ballots[i]);
                var tally = view.GetProperty("tally");
                tally.GetProperty("answered").GetInt32().ShouldBe(ballots.Length);
                tally.GetProperty("counts").ValueKind.ShouldBe(JsonValueKind.Null);
                if (room is null)
                {
                    tally.GetProperty("room").ValueKind.ShouldBe(JsonValueKind.Null);
                }
                else
                {
                    tally.GetProperty("room").EnumerateArray().Select(n => n.GetDecimal()).ShouldBe(room);
                }
            }

            var round = (await talk.PollResultsAsync()).ShouldHaveSingleItem();
            round.GetProperty("open").GetBoolean().ShouldBe(phase == "open");
            round.GetProperty("answered").GetInt32().ShouldBe(ballots.Length);
            round.GetProperty("settings").GetRawText().ShouldBe(settings);
            round.GetProperty("results").GetRawText().ShouldBe(agentResults);

            var printed = (await talk.PrintAsync()).ShouldHaveSingleItem();
            printed.GetProperty("phase").GetString().ShouldBe(phase);
            printed.GetProperty("answered").GetInt32().ShouldBe(ballots.Length);
            printed.GetProperty("results").GetRawText().ShouldBe(results);
            // No real number on a phone or in print before it is shown.
            if (printed.TryGetProperty("answer", out var answer))
            {
                answer.ValueKind.ShouldBe(JsonValueKind.Null);
            }
        }
    }

    // A pin's place means something on one picture only, so another picture is another round.
    [Test]
    public async Task Arrive_WhenThePinPictureChanged_ShouldStartANewRound()
    {
        await using var talk = await StartAsync("pin", JsonSerializer.Serialize(new { question = "Where does the office need work?" }));
        var first = talk.Image;
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);
        var guests = await talk.AnswerAsync([[900, 100]]);
        await talk.PresenterOnAsync(LiveQuestion.OTHER);

        var second = await talk.UploadAsync();
        (await talk.Question.EditAsync(PinSlots("Where does the office need work?", second))).ShouldBeNull();
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);

        var rounds = await talk.PollResultsAsync();
        rounds.Select(r => (r.GetProperty("number").GetInt32(), r.GetProperty("open").GetBoolean(), r.GetProperty("answered").GetInt32()))
            .ShouldBe([(1, false, 1), (2, true, 0)]);
        rounds.Select(r => r.GetProperty("settings").GetProperty("image").GetString()).ShouldBe([first, second]);
        const string NONE = """{"type":"pin","dots":[],"busiest":null}""";
        rounds.Select(r => r.GetProperty("results").GetRawText())
            .ShouldBe(["""{"type":"pin","dots":[[910,110,1]],"busiest":{"region":"topRight","count":1}}""", NONE]);
        var presenter = await talk.PresenterViewAsync();
        presenter.GetProperty("number").GetInt32().ShouldBe(2);
        presenter.GetProperty("ask").GetProperty("image").GetProperty("image").GetString().ShouldBe(second);
        presenter.GetProperty("results").GetRawText().ShouldBe(NONE);
        var view = await talk.GuestViewAsync(guests[0]);
        view.GetProperty("activity").GetProperty("number").GetInt32().ShouldBe(2);
        view.GetProperty("mine").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Answers_WhenResultsWaitForTheClose_ShouldKeepThemFromGuestsUntilThen()
    {
        var slots = JsonSerializer.Serialize(new { question = "Where should the next month go?", options = new[] { "Speed", "Tests" } });
        await using var talk = await StartAsync("points", slots, poll: new { results = "afterClose" });
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);
        // 70+40 = 110, 55. 30+60 = 90, 45.
        var guests = await talk.AnswerAsync([[70, 30], [40, 60]]);
        const string RESULTS = """{"type":"points","rows":[{"average":55,"total":110},{"average":45,"total":90}],"order":[0,1]}""";

        (await talk.PresenterViewAsync()).GetProperty("results").GetRawText().ShouldBe(RESULTS);
        foreach (var guest in guests)
        {
            var tally = (await talk.GuestViewAsync(guest)).GetProperty("tally");
            tally.GetProperty("answered").GetInt32().ShouldBe(2);
            tally.GetProperty("room").ValueKind.ShouldBe(JsonValueKind.Null);
        }

        await talk.PressAsync("close");

        (await talk.PresenterViewAsync()).GetProperty("results").GetRawText().ShouldBe(RESULTS);
        foreach (var guest in guests)
        {
            var tally = (await talk.GuestViewAsync(guest)).GetProperty("tally");
            tally.GetProperty("room").EnumerateArray().Select(n => n.GetDecimal()).ShouldBe([55m, 45m]);
        }
    }

    [Test]
    public async Task Arrive_WhenStepsChanged_ShouldKeepTheOldRoundsResults()
    {
        await using var talk = await StartAsync("scales", LiveQuestion.Scales());
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);
        // 4+5 = 9, 4.5. 1+2 = 3, 1.5. On 1 to 5.
        await talk.AnswerAsync([[4, 1], [5, 2]]);
        await talk.PresenterOnAsync(LiveQuestion.OTHER);

        // Ten steps from 0, so the old counts read with the new steps would be one step out and five short.
        (await talk.Question.EditAsync(LiveQuestion.Scales(min: 0, max: 9))).ShouldBeNull();
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);
        // 9 is no answer on the old scale. 9+8 = 17, 8.5. 0+1 = 1, 0.5.
        var guests = await talk.AnswerAsync([[9, 0], [8, 1]]);

        const string OLD = """{"type":"scales","rows":[{"average":4.5,"counts":[0,0,0,1,1]},{"average":1.5,"counts":[1,1,0,0,0]}]}""";
        const string NEW = """{"type":"scales","rows":[{"average":8.5,"counts":[0,0,0,0,0,0,0,0,1,1]},{"average":0.5,"counts":[1,1,0,0,0,0,0,0,0,0]}]}""";
        var rounds = await talk.PollResultsAsync();
        rounds.Select(r => (r.GetProperty("number").GetInt32(), r.GetProperty("open").GetBoolean())).ShouldBe([(1, false), (2, true)]);
        rounds.Select(r => r.GetProperty("settings").GetRawText()).ShouldBe(["""{"min":1,"max":5}""", """{"min":0,"max":9}"""]);
        rounds.Select(r => r.GetProperty("results").GetRawText()).ShouldBe([OLD, NEW]);

        var presenter = await talk.PresenterViewAsync();
        presenter.GetProperty("number").GetInt32().ShouldBe(2);
        presenter.GetProperty("results").GetRawText().ShouldBe(NEW);
        var earlier = presenter.GetProperty("rounds").EnumerateArray().ShouldHaveSingleItem();
        (earlier.GetProperty("number").GetInt32(), earlier.GetProperty("answered").GetInt32()).ShouldBe((1, 2));

        var view = await talk.GuestViewAsync(guests[0]);
        view.GetProperty("activity").GetProperty("number").GetInt32().ShouldBe(2);
        view.GetProperty("tally").GetProperty("room").EnumerateArray().Select(n => n.GetDecimal()).ShouldBe([8.5m, 0.5m]);

        var printed = (await talk.PrintAsync()).ShouldHaveSingleItem();
        printed.GetProperty("number").GetInt32().ShouldBe(2);
        printed.GetProperty("results").GetRawText().ShouldBe(NEW);
    }

    [Test]
    public async Task ClosedRound_WhenTheGuestReadsGerman_ShouldKeepGermanTexts()
    {
        await using var talk = await StartAsync("scales", LiveQuestion.Scales(minLabel: "Not at all"));
        await talk.TranslateToGermanAsync(new Dictionary<string, string?>
        {
            ["/question"] = "Wie wahr ist das?",
            ["/statements/0"] = "Wir kennen unsere Nutzer",
            ["/statements/1"] = "Wir liefern klein",
            ["/minLabel"] = "Gar nicht",
        });
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);
        var guest = (await talk.AnswerAsync([[4, 2]]))[0];

        ShouldBeGerman(await talk.GuestViewAsync(guest, "de"), "open");

        await talk.PressAsync("close");

        ShouldBeGerman(await talk.GuestViewAsync(guest, "de"), "closed");

        static void ShouldBeGerman(JsonElement view, string phase)
        {
            var activity = view.GetProperty("activity");
            activity.GetProperty("phase").GetString().ShouldBe(phase);
            activity.GetProperty("question").GetString().ShouldBe("Wie wahr ist das?");
            Texts(activity).ShouldBe(["Wir kennen unsere Nutzer", "Wir liefern klein"]);
            activity.GetProperty("ask").GetProperty("minLabel").GetString().ShouldBe("Gar nicht");
            view.GetProperty("tally").GetProperty("room").EnumerateArray().Select(n => n.GetDecimal()).ShouldBe([4m, 2m]);
        }
    }

    [Test]
    public async Task ClosedRound_WhenAStatementIsReworded_ShouldStayTheCurrentRound()
    {
        await using var talk = await StartAsync("scales", LiveQuestion.Scales());
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);
        var guest = (await talk.AnswerAsync([[4, 2]]))[0];
        await talk.PressAsync("close");

        (await talk.Question.EditAsync(LiveQuestion.Scales(statements: ["We know who uses it", "We ship small"]))).ShouldBeNull();

        var presenter = await talk.PresenterViewAsync();
        (presenter.GetProperty("phase").GetString(), presenter.GetProperty("number").GetInt32(), presenter.GetProperty("answered").GetInt32())
            .ShouldBe(("closed", 1, 1));
        // The closed view has the texts the round ran with, not the reworded ones.
        Texts(presenter).ShouldBe(LiveQuestion.STATEMENTS);
        (await talk.GuestViewAsync(guest)).GetProperty("activity").GetProperty("phase").GetString().ShouldBe("closed");

        await talk.PresenterOnAsync(LiveQuestion.OTHER);
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);

        (await talk.Question.RoundsAsync()).ShouldHaveSingleItem().ClosedAt.ShouldBeNull();
    }

    // A closed round whose texts have moved is history, as one of another shape is, until they move back.
    [Test]
    public async Task Arrive_WhenStatementsWereSwappedAfterTheClose_ShouldStartANewRound()
    {
        await using var talk = await StartAsync("scales", LiveQuestion.Scales());
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);
        var guest = (await talk.AnswerAsync([[4, 2]]))[0];
        // Closed by the button, so the presenter and the guest are still on the slide when it is edited.
        await talk.PressAsync("close");
        var swapped = LiveQuestion.Scales(statements: [LiveQuestion.STATEMENTS[1], LiveQuestion.STATEMENTS[0]]);

        (await talk.Question.EditAsync(swapped)).ShouldBeNull();

        var presenter = await talk.PresenterViewAsync();
        var view = await talk.GuestViewAsync(guest);
        var printed = await talk.PrintAsync();
        var kept = (await talk.PollResultsAsync()).ShouldHaveSingleItem();
        // The record keeps the round with the texts and numbers it ran with.
        Texts(kept).ShouldBe(LiveQuestion.STATEMENTS);
        kept.GetProperty("results").GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("average").GetDecimal()).ShouldBe([4m, 2m]);
        // Every other reader has a draft of round 2, with nothing from round 1.
        presenter.GetProperty("phase").GetString().ShouldBe("draft");
        presenter.GetProperty("number").GetInt32().ShouldBe(2);
        presenter.GetProperty("answered").GetInt32().ShouldBe(0);
        presenter.GetProperty("results").GetRawText().ShouldBe(
            """{"type":"scales","rows":[{"average":null,"counts":[0,0,0,0,0]},{"average":null,"counts":[0,0,0,0,0]}]}""");
        var activity = view.GetProperty("activity");
        (activity.GetProperty("phase").GetString(), activity.GetProperty("number").GetInt32()).ShouldBe(("draft", 2));
        view.GetProperty("mine").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("tally").ValueKind.ShouldBe(JsonValueKind.Null);
        printed.ShouldBeEmpty();

        // Swapped back, round 1 is the current one again.
        (await talk.Question.EditAsync(LiveQuestion.Scales())).ShouldBeNull();
        var back = await talk.PresenterViewAsync();
        (back.GetProperty("phase").GetString(), back.GetProperty("number").GetInt32(), back.GetProperty("answered").GetInt32())
            .ShouldBe(("closed", 1, 1));
        (await talk.PrintAsync()).ShouldHaveSingleItem();

        (await talk.Question.EditAsync(swapped)).ShouldBeNull();
        await talk.PresenterOnAsync(LiveQuestion.OTHER);
        await talk.PresenterOnAsync(LiveQuestion.SLIDE);

        var rounds = await talk.Question.RoundsAsync();
        rounds.Select(r => (r.Number, Open: r.ClosedAt == null)).ShouldBe([(1, false), (2, true)]);
        rounds[0].Final.ShouldNotBeNull().Options.ShouldBe(LiveQuestion.STATEMENTS);
    }

    // What every reader should say of a type's ballots: its results, the number per text a phone gets, and its settings.
    public sealed record Expected(string Results, decimal[]? Room, string Settings, object? Poll, string? AgentResults);

    private static TestCaseData Case(
        string name, string layout, object slots, int[][] ballots, string results, decimal[]? room, string settings, object? poll = null, string? agentResults = null)
        => new TestCaseData(layout, JsonSerializer.Serialize(slots), ballots, new Expected(results, room, settings, poll, agentResults)).SetArgDisplayNames(name);

    private static string PinSlots(string question, string image)
        => JsonSerializer.Serialize(new { question, image = new { image, alt = "A floor plan" } });

    private static IEnumerable<int> Numbers(JsonElement list) => list.EnumerateArray().Select(n => n.GetInt32());

    private static IEnumerable<string?> Texts(JsonElement of) => of.GetProperty("options").EnumerateArray().Select(o => o.GetString());

    // A live deck with a quote on slide 1 and the question on slide 2, and its presenter window on slide 1.
    private async Task<Talk> StartAsync(string layout, string slots, object? poll = null)
    {
        // A pin's picture has to be uploaded to the deck first, so its slide starts as a grid and takes the pin layout
        // once the picture is there, before any round.
        var pin = layout == PinQuestion.LAYOUT;
        var question = pin
            ? await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, GridQuestion.LAYOUT, QuestionSeed.GRID)
            : await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, layout, slots, poll);
        var presenter = await PresentationStates.ConnectAsync(Factory, SignedInAs);
        await presenter.JoinAsync(question.Deck, "presenter-window");
        var talk = new Talk(this, question, presenter);
        if (pin)
        {
            var image = await talk.UploadAsync();
            using var parsed = JsonDocument.Parse(slots);
            (await question.EditAsync(PinSlots(parsed.RootElement.GetProperty("question").GetString()!, image), layout)).ShouldBeNull();
            talk.Question = question with { Layout = layout };
            talk.Image = image;
            // The new layout takes its own default, so what the case asks for is set after.
            if (poll is not null)
            {
                await talk.ResultsLiveAsync();
            }
        }

        return talk;
    }

    private sealed class Talk(QuestionPairTests test, LiveQuestion question, PresentationStates presenter) : IAsyncDisposable
    {
        private readonly List<GuestClient> _guests = [];

        public LiveQuestion Question { get; set; } = question;

        // The id of a pin slide's picture.
        public string Image { get; set; } = "";

        public async Task ResultsLiveAsync()
        {
            await using var agent = await McpTestClient.ConnectAsAsync(test.Factory, test.SignedInAs);
            await SlideCalls.OkAsync(agent, "update_poll", new { deck = Question.Deck, slide = LiveQuestion.SLIDE, results = "live" });
        }

        // Another picture on the deck.
        public async Task<string> UploadAsync()
        {
            await using var agent = await McpTestClient.ConnectAsAsync(test.Factory, test.SignedInAs);
            return await ImageSeed.UploadAsync(agent, test.Factory, Question.Deck, ImageSeed.Bytes("image/png"));
        }

        // The registry runs the arrival rule before this returns.
        public Task PresenterOnAsync(int slide) => presenter.UpdateAsync(Question.Deck, slide, step: 0);

        // One new guest per ballot: joins, reads the round off its view and sends.
        public async Task<IReadOnlyList<GuestClient>> AnswerAsync(int[][] ballots)
        {
            var guests = new List<GuestClient>();
            foreach (var values in ballots)
            {
                var guest = await GuestClient.ConnectAsync(test.Factory);
                _guests.Add(guest);
                guests.Add(guest);
                await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", Question.Code);
                var round = (await GuestViewAsync(guest)).GetProperty("activity").GetProperty("round").GetString();
                await OkAsync(await guest.AnswerAsync(Question.Code, new { round, values, revision = 0 }));
            }
            return guests;
        }

        public async Task<JsonElement> GuestViewAsync(GuestClient guest, string? language = null)
            => await OkAsync(await (language is null ? guest.GetPollAsync(Question.Code) : guest.GetPollAsync(Question.Code, language)));

        public async Task<JsonElement> PresenterViewAsync()
            => await OkAsync(await test.Client.GetAsync($"/api/decks/{Question.Deck}/polls/{LiveQuestion.SLIDE}"));

        // The presenter's button.
        public async Task PressAsync(string action)
            => await OkAsync(await test.Client.PostAsync($"/api/decks/{Question.Deck}/polls/{LiveQuestion.SLIDE}/{action}", null));

        public async Task<IReadOnlyList<JsonElement>> PollResultsAsync()
        {
            await using var agent = await McpTestClient.ConnectAsAsync(test.Factory, test.SignedInAs);
            var results = await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = Question.Deck, slide = LiveQuestion.SLIDE });
            return results.GetProperty("sessions").EnumerateArray().ShouldHaveSingleItem().GetProperty("rounds").EnumerateArray().ToList();
        }

        public async Task<IReadOnlyList<JsonElement>> PrintAsync()
        {
            var token = test.Factory.Services.GetRequiredService<IRenderTokens>().Issue(Question.Deck, RenderPurpose.Print);
            using var browser = test.ClientFor(TestUser.Anonymous);
            browser.DefaultRequestHeaders.Add("X-Render-Token", token);
            var view = await OkAsync(await browser.GetAsync($"/api/render/{Question.Deck}/print"));
            return view.GetProperty("polls").EnumerateArray().ToList();
        }

        public async Task TranslateToGermanAsync(Dictionary<string, string?> lines)
        {
            await using var agent = await McpTestClient.ConnectAsAsync(test.Factory, test.SignedInAs);
            await SlideCalls.OkAsync(agent, "set_translations", new { deck = Question.Deck, enabled = true, primary = "en", languages = new[] { "de" } });
            var revision = (await SlideCalls.SlidesAsync(agent, Question.Deck))[LiveQuestion.SLIDE - 1].GetProperty("revision").GetInt64();
            await SlideCalls.OkAsync(agent, "translate_slides", new { deck = Question.Deck, language = "de", slides = new[] { new { slide = LiveQuestion.SLIDE, revision, lines } } });
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var guest in _guests)
            {
                await guest.DisposeAsync();
            }
            await presenter.DisposeAsync();
        }

        private static async Task<JsonElement> OkAsync(HttpResponseMessage response)
        {
            response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            return await response.Content.ReadFromJsonAsync<JsonElement>();
        }
    }
}
