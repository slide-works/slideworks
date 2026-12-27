using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// The quiz's server parts together (SW-11 C5 to C10), with nothing faked between them: the quiz is added with add_slide,
// the presenter moves over the hub and presses the routes, the app's own deadline service opens and closes the questions,
// guests name themselves and answer on their routes, and every message is compared with its sample in quiz.json. The deck
// is a quote, the quiz of three questions with a leaderboard after the first, and a quote, so the quiz's steps are: 0 start,
// 1 question 1, 2 its leaderboard, 3 question 2, 4 question 3, 5 to 8 the winners.
[TestFixture]
[CancelAfter(120000)]
public class QuizPairTests : ApiTestFixture
{
    private const string SPEED = "speed";
    private const string ACCURACY = "accuracy";
    private const int LATE = -1;

    private static readonly string[] _names = ["Ploy", "Noor", "Aiko", "Marcus"];

    [SetUp]
    public void NewMinute() => Clock.Advance(TimeSpan.FromMinutes(2));

    // Each guest's pick (from 0) and the second it is sent in, by question and then in the order of _names. The correct
    // picks are 1, 0 and 1, and the limit 20 seconds. LATE is sent 200 ms after the time is up.
    //
    // Speed, 1000 x (1 - seconds / 20) for a right one:
    //   Ploy   900 + 0 + 700 = 1600 (in 2 + 1 + 6 = 9 s)
    //   Noor   500 + 800 + 600 = 1900 (10 + 4 + 8 = 22 s)
    //   Aiko     0 + 900 + 500 = 1400 (1 + 2 + 10 = 13 s)
    //   Marcus   0 + 200 + 950 = 1150 (20 + 16 + 1 = 37 s)
    private static readonly (int Pick, int Second)[][] _speedBallots =
    [
        [(1, 2), (1, 10), (0, 1), (LATE, 20)],
        [(1, 1), (0, 4), (0, 2), (0, 16)],
        [(1, 6), (1, 8), (1, 10), (1, 1)],
    ];

    // Accuracy, 1000 for a right one. Noor misses the last, so all four have 2000 and the total time alone places them:
    // Ploy 9 s, Aiko 13 s, Noor 22 s, Marcus 37 s.
    private static readonly (int Pick, int Second)[][] _accuracyBallots =
    [
        _speedBallots[0],
        _speedBallots[1],
        [(1, 6), (0, 8), (1, 10), (1, 1)],
    ];

    [Test]
    public async Task Play_InSpeed_ShouldGiveTheExpectedWinner()
    {
        await using var talk = await StartAsync(SPEED);

        await talk.PlayAsync(_speedBallots);

        await talk.ShouldEndAsync(
        [
            new("Noor", 1, 1900, 3, 22000),
            new("Ploy", 2, 1600, 2, 9000),
            new("Aiko", 3, 1400, 2, 13000),
            new("Marcus", 4, 1150, 2, 37000),
        ]);
        // Marcus's late answer is not among the first question's.
        (await talk.RoundsAsync()).ShouldBe([new(1, true, 3), new(2, true, 4), new(3, true, 4)]);
    }

    [Test]
    public async Task Play_InAccuracy_ShouldSplitATieByTime()
    {
        await using var talk = await StartAsync(ACCURACY);

        await talk.PlayAsync(_accuracyBallots);

        await talk.ShouldEndAsync(
        [
            new("Ploy", 1, 2000, 2, 9000),
            new("Aiko", 2, 2000, 2, 13000),
            new("Noor", 3, 2000, 2, 22000),
            new("Marcus", 4, 2000, 2, 37000),
        ]);
        (await talk.RoundsAsync()).ShouldBe([new(1, true, 3), new(2, true, 4), new(3, true, 4)]);
    }

    [Test]
    public async Task Guest_ThroughTheWholeQuiz_ShouldNeverGetWhatItMayNotKnow()
    {
        await using var talk = await StartAsync(SPEED);
        var privacy = new Privacy(talk);
        await privacy.TranslateAsync();
        talk.Seen = privacy.CheckAsync;
        talk.Read = privacy.CheckOne;

        await talk.PlayAsync(_speedBallots);

        // Every moment was searched, and the presenter's view of the last one has what the phones were searched for.
        privacy.Moments.ShouldBe(18);
        var presenter = (await talk.PresenterViewAsync()).GetRawText();
        _names.Take(3).ShouldAllBe(name => presenter.Contains(name));
    }

    [Test]
    public async Task ComeBack_AfterTheBoard_ShouldKeepThePoints()
    {
        await using var talk = await StartAsync(SPEED);
        await talk.StartQuizAsync();
        await talk.QuestionAsync(1, 1, _speedBallots[0]);
        await talk.BoardAsync();
        int[] points = [900, 500, 0, 0];
        await talk.ShouldHavePointsAsync(points);

        // Back from the slide after and from the slide before, sending the step the app sends on entering a slide.
        foreach (var (away, sent) in new[] { (3, 8), (1, 0) })
        {
            await talk.MoveAsync(away, 0);

            var landed = await talk.MoveAsync(Talk.QUIZ, sent);

            landed.GetProperty("step").GetInt32().ShouldBe(2);
            (await talk.PresenterViewAsync()).GetProperty("quiz").GetProperty("stage").GetString().ShouldBe("board");
            await talk.ShouldHavePointsAsync(points);
        }

        await talk.ReconnectAsync(0);
        await talk.ShouldHavePointsAsync(points);

        // The next question adds to them, and a shown question come back to is not run again.
        await talk.QuestionAsync(2, 3, _speedBallots[1]);
        int[] after = [900, 1300, 900, 200];
        await talk.ShouldHavePointsAsync(after);
        await talk.MoveAsync(3, 0);
        (await talk.MoveAsync(Talk.QUIZ, 0)).GetProperty("step").GetInt32().ShouldBe(3);
        var quiz = (await talk.PresenterViewAsync()).GetProperty("quiz");
        quiz.GetProperty("phase").GetString().ShouldBe("shown");
        await talk.ShouldHavePointsAsync(after);
        (await talk.RoundsAsync()).Count.ShouldBe(2);
    }

    // Server A has the presenter and takes the presses; server B has the guests, their answers and, for the first question,
    // the deadline alone. From then on both servers' deadline services are at work, and the last question's close is pressed
    // on A just as its time runs out. Play again is pressed on B.
    [Test]
    public async Task Play_OnTwoServers_ShouldCloseEachQuestionOnce()
    {
        var onlyB = true;
        var hosts = 0;
        var silenced = 0;
        await using var pods = await TwoInstances.StartAsync(
            Clock,
            configureServices: services =>
            {
                var source = services.Single(d => d.ServiceType == typeof(IRoundDeadlineSource) && d.ImplementationType == typeof(QuizDeadlineSource));
                services.Remove(source);
                services.AddSingleton<IRoundDeadlineSource>(provider => new PodDeadlines(
                    ActivatorUtilities.CreateInstance<QuizDeadlineSource>(provider),
                    () =>
                    {
                        var silent = onlyB && provider.GetRequiredService<IConfiguration>()[PodDeadlines.POD] == "1";
                        if (silent)
                        {
                            Interlocked.Increment(ref silenced);
                        }
                        return silent;
                    }));
            },
            hostConfig: () => new Dictionary<string, string?> { [PodDeadlines.POD] = (++hosts).ToString() });
        using var onA = pods.A.ClientFor(SignedInAs);
        using var onB = pods.B.ClientFor(SignedInAs);
        await using var talk = await Talk.StartAsync(pods.A.Factory, pods.B.Factory, onA, Clock, SPEED);
        talk.FirstQuestionClosed = () => onlyB = false;
        talk.RaceTheLastClose = true;
        talk.UnnamedReadAtTheFirstQuestion = true;

        await talk.PlayAsync(_speedBallots);

        await talk.ShouldEndAsync(
        [
            new("Noor", 1, 1900, 3, 22000),
            new("Ploy", 2, 1600, 2, 9000),
            new("Aiko", 3, 1400, 2, 13000),
            new("Marcus", 4, 1150, 2, 37000),
        ]);
        // Server A was asked while it was silent, so the first question was B's to close.
        silenced.ShouldBeGreaterThan(0);
        var rounds = await talk.RoundsAsync();
        rounds.Select(r => (r.Question, r.Closed, r.Answered)).ShouldBe([(1, true, 3), (2, true, 4), (3, true, 4)]);
        foreach (var question in new[] { 1, 2, 3 })
        {
            (await talk.LoggedAsync($"closed quiz question {question} ")).ShouldBe(1, $"question {question}");
        }
        // The deadline services open the first and the last; the second is opened by hand.
        foreach (var question in new[] { 1, 3 })
        {
            (await talk.LoggedAsync($"opened quiz question {question} ")).ShouldBe(1, $"question {question}");
        }

        var first = (await talk.PresenterViewAsync()).GetProperty("quiz").GetProperty("run").GetString()!;
        talk.ForgetStates();
        using (var response = await onB.PostAsJsonAsync($"/api/decks/{talk.Deck}/quiz/{Talk.QUIZ}/again", new { run = first }))
        {
            response.StatusCode.ShouldBe(HttpStatusCode.OK);
        }

        var start = await talk.ControlAsync("start", null, run: run => run != first);
        start.GetProperty("control").GetProperty("quiz").GetProperty("step").GetInt32().ShouldBe(0);
        (await talk.PresenterMovedToAsync(Talk.QUIZ, 0)).ShouldBeTrue();
        for (var i = 0; i < _names.Length; i++)
        {
            var own = (await talk.GuestViewAsync(i)).GetProperty("quiz");
            own.GetProperty("name").GetString().ShouldBe(_names[i]);
            own.GetProperty("points").ValueKind.ShouldBe(JsonValueKind.Null);
        }
    }

    private Task<Talk> StartAsync(string scoring) => Talk.StartAsync(Factory, Factory, Client, Clock, scoring);

    private sealed record Place(string Name, int Position, int Points, int Right, int TimeMs);

    private sealed record Round(int Question, bool Closed, int Answered);

    // What a phone may know at a moment: the question's number, its options, its correct option, and its own points.
    private sealed record May(int? Question = null, bool Options = false, bool Correct = false, bool Results = false);

    // A server whose deadline service finds nothing to do while silent.
    private sealed class PodDeadlines(QuizDeadlineSource inner, Func<bool> silent) : IRoundDeadlineSource, IDrainedOnStop
    {
        public const string POD = "Test:Pod";

        public Task<DateTimeOffset?> NextAsync() => silent() ? Task.FromResult<DateTimeOffset?>(null) : inner.NextAsync();

        public Task RunDueAsync(DateTimeOffset now) => silent() ? Task.CompletedTask : inner.RunDueAsync(now);

        public Task DrainAsync() => inner.DrainAsync();
    }

    // One talk that plays the quiz: the presenter's connections and presses on one host, the guests on another (or the same).
    private sealed class Talk : IAsyncDisposable
    {
        public const int QUIZ = 2;

        private const int LIMIT = 20;

        private static readonly int[] _correct = [2, 1, 2];

        private readonly WebApplicationFactory<ApiMarker> _presses;
        private readonly WebApplicationFactory<ApiMarker> _phones;
        private readonly HttpClient _owner;
        private readonly FakeTimeProvider _clock;
        private readonly string _scoring;
        private readonly JsonElement _samples;
        private readonly List<GuestClient> _guests = [];
        private HubReceiver _screen = null!;
        private PresentationStates _presenter = null!;
        private string _run = "";
        private readonly List<string> _assigned = [];

        private Talk(WebApplicationFactory<ApiMarker> presses, WebApplicationFactory<ApiMarker> phones, HttpClient owner, FakeTimeProvider clock, string scoring)
        {
            (_presses, _phones, _owner, _clock, _scoring) = (presses, phones, owner, clock, scoring);
            using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "quiz.json")));
            _samples = document.RootElement.Clone();
        }

        public string Deck { get; private set; } = "";

        public string Code { get; private set; } = "";

        public WebApplicationFactory<ApiMarker> Phones => _phones;

        public IReadOnlyList<GuestClient> Guests => _guests;

        // Told of every moment, with the frames the first guest was pushed on the way to it.
        public Func<May, IReadOnlyList<JsonElement>, Task>? Seen { get; set; }

        // Told of every other body a guest is sent.
        public Action<int, JsonElement>? Read { get; set; }

        public Action FirstQuestionClosed { get; set; } = () => { };

        public bool RaceTheLastClose { get; set; }

        // One guest on each host who picks no name reads at question 1, so both hosts give a name at once.
        public bool UnnamedReadAtTheFirstQuestion { get; set; }

        public static async Task<Talk> StartAsync(
            WebApplicationFactory<ApiMarker> presses, WebApplicationFactory<ApiMarker> phones, HttpClient owner, FakeTimeProvider clock, string scoring)
        {
            var talk = new Talk(presses, phones, owner, clock, scoring);
            await using (var agent = await McpTestClient.ConnectAsAsync(presses, TestUser.Sam))
            {
                talk.Deck = await DeckSeed.CreateDeckAsync(agent);
                await DeckSeed.AddQuoteAsync(agent, talk.Deck, "Small batches ship sooner");
                var slots = new
                {
                    title = "On-call basics: what did you learn?",
                    questions = new object[]
                    {
                        new { question = "What do you do first when a deploy breaks the site?", options = new[] { "Find out who wrote it", "Roll it back", "Fix it forward", "Wait and watch" }, leaderboard = true },
                        new { question = "An alert that needs no action should be deleted.", kind = "true-false" },
                        new { question = "Who do you page when the database is full?", options = new[] { "The whole team", "Whoever is on call" } },
                    },
                };
                await SlideCalls.OkAsync(agent, "add_slide", new { deck = talk.Deck, layout = "quiz", slots, quiz = new { scoring, limit = LIMIT, correct = _correct } });
                await DeckSeed.AddQuoteAsync(agent, talk.Deck, "Ship it");
            }
            using var live = await owner.PostAsync($"/api/decks/{talk.Deck}/live", null);
            live.EnsureSuccessStatusCode();
            talk.Code = (await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
            talk._screen = await HubReceiver.StartAsync(presses, TestUser.Sam);
            await talk._screen.Connection.InvokeAsync("WatchAudience", talk.Deck);
            talk._presenter = await PresentationStates.ConnectAsync(presses, TestUser.Sam);
            await talk._presenter.JoinAsync(talk.Deck, "k-presenter");
            return talk;
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var guest in _guests)
            {
                await guest.DisposeAsync();
            }
            await _presenter.DisposeAsync();
            await _screen.DisposeAsync();
        }

        public async Task PlayAsync((int Pick, int Second)[][] ballots)
        {
            await StartQuizAsync();
            await QuestionAsync(1, 1, ballots[0]);
            FirstQuestionClosed();
            await BoardAsync();
            await QuestionAsync(2, 3, ballots[1]);
            await QuestionAsync(3, 4, ballots[2]);
            foreach (var (revealed, sample) in new[] { (0, "winnersRevealingNone"), (1, "winnersRevealingThird"), (2, "winnersRevealingSecond"), (3, "winnersDone") })
            {
                await MoveAsync(QUIZ, 5 + revealed);
                await MomentAsync(sample, "winners", null, revealed, new May(Results: revealed == 3));
            }
        }

        // The start screen: the room joins, each guest takes a suggestion's place with their own name.
        public async Task StartQuizAsync()
        {
            await MoveAsync(QUIZ, 0);
            var made = await ControlAsync("start", null);
            Shape(made, "startNobodyNamed", "pollControl", ScreenShapes.QuizControl);
            foreach (var name in _names)
            {
                var guest = await GuestClient.ConnectAsync(_phones);
                _guests.Add(guest);
                var state = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", Code);
                ShapeState(state, "startNoName");
                Read?.Invoke(_guests.Count - 1, state);
                ShapeGuest(await GuestViewAsync(_guests.Count - 1), "startNoName");

                using var suggestion = await guest.GetPathAsync($"/api/join/{Code}/quiz/suggestion");
                var suggested = await ReadAsync(suggestion, HttpStatusCode.OK);
                JsonShape.AssertMatches(suggested, Action("suggestion"), "suggestion", ScreenShapes.QuizActions);
                using var set = await guest.PutPathAsync($"/api/join/{Code}/quiz/name", new { name });
                var named = await ReadAsync(set, HttpStatusCode.OK);
                JsonShape.AssertMatches(named, Action("name"), "name", ScreenShapes.QuizActions);
                named.GetProperty("name").GetString().ShouldBe(name);
                Read?.Invoke(_guests.Count - 1, named);
            }
            using var players = await _owner.GetAsync($"/api/decks/{Deck}/quiz/{QUIZ}/players");
            var list = await ReadAsync(players, HttpStatusCode.OK);
            JsonShape.AssertMatches(list, Action("players"), "players", ScreenShapes.QuizActions);
            list.GetProperty("players").EnumerateArray().Select(p => p.GetProperty("name").GetString()).ShouldBe(_names, ignoreOrder: true);
            // The names reach the big screen with the poll's pump.
            _clock.Advance(TimeSpan.FromSeconds(1));
            JsonElement named4;
            do
            {
                named4 = await ControlAsync("start", null);
            }
            while (named4.GetProperty("control").GetProperty("quiz").GetProperty("wall").GetArrayLength() < _names.Length);
            Shape(named4, _scoring == SPEED ? "startNamed" : "startAccuracy", "pollControl", ScreenShapes.QuizControl);
            for (var i = 0; i < _guests.Count; i++)
            {
                ShapeGuest(await GuestViewAsync(i), "startNamed");
            }
            await SeeAsync(new May(), []);
        }

        // One question from Get ready to its shown answer. The second is opened and closed by the presenter's presses, the
        // others by the deadline service.
        public async Task QuestionAsync(int question, int step, (int Pick, int Second)[] ballots)
        {
            var byHand = question == 2;
            var correct = _correct[question - 1] - 1;
            await MoveAsync(QUIZ, step);
            if (question == 1 && UnnamedReadAtTheFirstQuestion)
            {
                await ReadUnnamedAsync();
            }
            await MomentAsync("ready", "question", "ready", 0, new May(question, Results: question > 1), question);

            if (byHand)
            {
                _clock.Advance(TimeSpan.FromSeconds(1));
                await PressAsync("start", question);
            }
            else
            {
                _clock.Advance(TimeSpan.FromSeconds(3));
            }
            var round = (await MomentAsync(_scoring == SPEED ? "open" : "openAccuracy", "question", "open", 0, new May(question, Options: true, Results: question > 1), question))
                .GetProperty("control").GetProperty("round").GetString()!;

            var passed = 0d;
            var inTime = ballots.Select((ballot, guest) => (ballot, guest)).Where(b => b.ballot.Pick != LATE).OrderBy(b => b.ballot.Second).ToList();
            foreach (var ((pick, second), guest) in inTime)
            {
                _clock.Advance(TimeSpan.FromSeconds(second - passed));
                passed = second;
                using var response = await _guests[guest].AnswerAsync(Code, new { round, picks = new[] { pick }, revision = 0 });
                var accepted = await ReadAsync(response, HttpStatusCode.OK);
                JsonShape.AssertMatches(accepted, _samples.GetProperty("answer").GetProperty("accepted"), "answer.accepted");
                accepted.GetProperty("elapsedMs").GetInt32().ShouldBe(second * 1000);
                Read?.Invoke(guest, accepted);
                var sent = await GuestViewAsync(guest);
                ShapeGuest(sent, "openSent");
                ShouldHaveAnswer(sent, pick, second);
            }
            var late = ballots.Select((ballot, guest) => (ballot, guest)).Where(b => b.ballot.Pick == LATE).Select(b => b.guest).ToList();
            if (late.Count > 0)
            {
                // After the time and before the close.
                _clock.Advance(TimeSpan.FromSeconds(LIMIT - passed) + TimeSpan.FromMilliseconds(200));
                passed = LIMIT + 0.2;
                foreach (var guest in late)
                {
                    using var response = await _guests[guest].AnswerAsync(Code, new { round, picks = new[] { correct }, revision = 0 });
                    var refused = await ReadAsync(response, HttpStatusCode.Conflict);
                    ShapeLate(refused);
                    refused.GetProperty("late").GetBoolean().ShouldBeTrue();
                    Read?.Invoke(guest, refused);
                }
            }

            Task<HttpResponseMessage>? pressed = null;
            if (byHand)
            {
                await PressAsync("close", question);
            }
            else
            {
                _clock.Advance(TimeSpan.FromSeconds(LIMIT - passed + 1));
                if (RaceTheLastClose && question == 3)
                {
                    pressed = _owner.PostAsJsonAsync($"/api/decks/{Deck}/quiz/{QUIZ}/close", new { run = _run, question });
                }
            }
            var trueFalse = question == 2;
            await MomentAsync(trueFalse ? "closedTrueFalse" : "closedAnswered", "question", "closed", 0, new May(question, Options: true), question,
                guest => ballots[guest].Pick == LATE ? "closedNotAnswered" : "closedAnswered");
            if (pressed is not null)
            {
                using var response = await pressed;
                response.StatusCode.ShouldBeOneOf(HttpStatusCode.OK, HttpStatusCode.Conflict);
            }

            await PressAsync("answer", question);
            string[] shownStates = ["shownRight", "shownTrueFalse", "shownLast"];
            var shown = shownStates[question - 1];
            await MomentAsync(shown, "question", "shown", 0, new May(question, Options: true, Correct: true, Results: true), question,
                guest => ShownTo(ballots[guest].Pick, correct));
            for (var i = 0; i < _guests.Count; i++)
            {
                ShouldHaveAnswer(await GuestViewAsync(i), ballots[i].Pick, ballots[i].Second);
            }
        }

        private async Task ReadUnnamedAsync()
        {
            await using var onPresses = await GuestClient.ConnectAsync(_presses);
            await using var onPhones = await GuestClient.ConnectAsync(_phones);
            await onPresses.Connection.InvokeAsync<JsonElement>("JoinAudience", Code);
            await onPhones.Connection.InvokeAsync<JsonElement>("JoinAudience", Code);

            var responses = await Task.WhenAll(onPresses.GetPollAsync(Code), onPhones.GetPollAsync(Code));

            foreach (var response in responses)
            {
                using (response)
                {
                    var own = (await ReadAsync(response, HttpStatusCode.OK)).GetProperty("quiz");
                    own.GetProperty("assigned").GetBoolean().ShouldBeTrue();
                    own.GetProperty("fromQuestion").GetInt32().ShouldBe(1);
                    _assigned.Add(own.GetProperty("name").GetString()!);
                }
            }
            _assigned.Concat(_names).ShouldBeUnique();
        }

        // The guest's own answer as their view has it: the pick and the time, or neither for one that came late.
        private static void ShouldHaveAnswer(JsonElement view, int pick, int second)
        {
            var mine = view.GetProperty("mine");
            var answer = view.GetProperty("quiz").GetProperty("answer");
            if (pick == LATE)
            {
                (mine.ValueKind, answer.ValueKind).ShouldBe((JsonValueKind.Null, JsonValueKind.Null));
                return;
            }
            mine.GetProperty("picks").EnumerateArray().Select(p => p.GetInt32()).ShouldBe([pick]);
            (answer.GetProperty("pick").GetInt32(), answer.GetProperty("elapsedMs").GetInt32()).ShouldBe((pick, second * 1000));
        }

        private static string ShownTo(int pick, int correct)
        {
            if (pick == LATE)
            {
                return "shownNoAnswer";
            }
            return pick == correct ? "shownRight" : "shownWrong";
        }

        public async Task BoardAsync()
        {
            await MoveAsync(QUIZ, 2);
            await MomentAsync("boardAfterFirst", "board", null, 0, new May(Results: true));
        }

        public async Task<JsonElement> MoveAsync(int slide, int step) => await _presenter.UpdateAsync(Deck, slide, step);

        // Forgets the states the presenter has been sent so far.
        public void ForgetStates() => _presenter.Received();

        private Task SeeAsync(May may, IReadOnlyList<JsonElement> pushed) => Seen?.Invoke(may, pushed) ?? Task.CompletedTask;

        public async Task<bool> PresenterMovedToAsync(int slide, int step)
        {
            while (true)
            {
                var state = await _presenter.NextAsync();
                if (state.GetProperty("slide").GetInt32() == slide && state.GetProperty("step").GetInt32() == step)
                {
                    return true;
                }
            }
        }

        public async Task ReconnectAsync(int guest)
        {
            var id = _guests[guest].GuestId;
            await _guests[guest].DisposeAsync();
            _guests[guest] = await GuestClient.ConnectAsync(_phones, guestId: id);
            var state = await _guests[guest].Connection.InvokeAsync<JsonElement>("JoinAudience", Code);
            Read?.Invoke(guest, state);
        }

        public async Task<JsonElement> GuestViewAsync(int guest)
        {
            using var response = await _guests[guest].GetPollAsync(Code);
            return await ReadAsync(response, HttpStatusCode.OK);
        }

        public async Task<JsonElement> PresenterViewAsync()
        {
            using var response = await _owner.GetAsync($"/api/decks/{Deck}/polls/{QUIZ}");
            return await ReadAsync(response, HttpStatusCode.OK);
        }

        public async Task ShouldHavePointsAsync(int[] points)
        {
            for (var i = 0; i < _guests.Count; i++)
            {
                (await GuestViewAsync(i)).GetProperty("quiz").GetProperty("points").GetInt32().ShouldBe(points[i], _names[i]);
            }
        }

        // The winners as the phones, the big screen and the results page have them.
        public async Task ShouldEndAsync(Place[] places)
        {
            foreach (var place in places)
            {
                var own = (await GuestViewAsync(Array.IndexOf(_names, place.Name))).GetProperty("quiz");
                new Place(
                    own.GetProperty("name").GetString()!,
                    own.GetProperty("place").GetInt32(),
                    own.GetProperty("points").GetInt32(),
                    own.GetProperty("right").GetInt32(),
                    own.GetProperty("timeMs").GetInt32()).ShouldBe(place);
            }

            var quiz = (await PresenterViewAsync()).GetProperty("quiz");
            quiz.GetProperty("podium").GetProperty("rows").EnumerateArray()
                .Select(r => (r.GetProperty("name").GetString()!, r.GetProperty("place").GetInt32(), r.GetProperty("points").GetInt32()))
                .ShouldBe(places.Take(3).Select(p => (p.Name, p.Position, p.Points)));

            using var response = await _owner.GetAsync($"/api/decks/{Deck}/quiz-results/{quiz.GetProperty("run").GetString()}");
            var results = await ReadAsync(response, HttpStatusCode.OK);
            using var sample = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "quiz-results.json")));
            JsonShape.AssertMatches(results, sample.RootElement.GetProperty("run"), "quiz-results run",
                "people[].answers[].pick", "people[].answers[].elapsedMs");
            var people = results.GetProperty("people").EnumerateArray()
                .Select(p => (p.GetProperty("name").GetString()!, p.GetProperty("place").GetInt32(), p.GetProperty("points").GetInt32(), p.GetProperty("timeMs").GetInt32()))
                .ToList();
            people.Take(places.Length).ShouldBe(places.Select(p => (p.Name, p.Position, p.Points, p.TimeMs)));
            // Whoever never answered shares the next place, with every question's full time.
            people.Skip(places.Length).ShouldBe(_assigned.Select(name => (name, places.Length + 1, 0, 3 * LIMIT * 1000)), ignoreOrder: true);
        }

        public async Task<IReadOnlyList<Round>> RoundsAsync()
        {
            await using var scope = _presses.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var rounds = await db.PollRounds.AsNoTracking()
                .Where(r => r.Kind == PollKind.Quiz && db.AudienceSessions.Any(s => s.Id == r.SessionId && s.DeckId == Deck))
                .OrderBy(r => r.Number)
                .ToListAsync();
            return [.. rounds.Select(r => new Round(r.Question!.Value, r.ClosedAt != null, r.Final?.Answered ?? 0))];
        }

        public async Task<int> LoggedAsync(string start)
        {
            await using var scope = _presses.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            return await db.ActivityEntries.AsNoTracking().CountAsync(e => e.DeckId == Deck && e.Summary.StartsWith(start));
        }

        // The next pollControl the big screen is sent of this state of the quiz.
        public async Task<JsonElement> ControlAsync(string stage, string? phase, int revealed = 0, int? question = null, Func<string, bool>? run = null)
        {
            while (true)
            {
                var next = await ScreenEventAsync();
                var quiz = next.GetProperty("control").GetProperty("quiz");
                if (Is(quiz, stage, phase, revealed, question) && (run is null || run(quiz.GetProperty("run").GetString()!)))
                {
                    _run = quiz.GetProperty("run").GetString()!;
                    return next;
                }
            }
        }

        private async Task<JsonElement> ScreenEventAsync()
        {
            while (true)
            {
                var next = await _screen.NextAudienceAsync();
                if (next.GetProperty("type").GetString() == "pollControl")
                {
                    return next;
                }
            }
        }

        // Waits for the big screen and the first guest to be pushed this state, then reads every guest's view, and compares
        // each with the sample. Returns the big screen's message.
        private async Task<JsonElement> MomentAsync(
            string sample, string stage, string? phase, int revealed, May may, int? question = null, Func<int, string>? guestSample = null)
        {
            var control = await ControlAsync(stage, phase, revealed, question);
            Shape(control, sample, "pollControl", ScreenShapes.QuizControl);
            var pushed = new List<JsonElement>();
            while (true)
            {
                var next = await _guests[0].NextAudienceAsync();
                pushed.Add(next);
                if (next.GetProperty("type").GetString() == "audienceState"
                    && next.TryGetProperty("activity", out var activity) && activity.ValueKind == JsonValueKind.Object
                    && activity.TryGetProperty("quiz", out var quiz) && Is(quiz, stage, phase, revealed, question))
                {
                    ShapeState(next, sample);
                    break;
                }
            }
            for (var i = 0; i < _guests.Count; i++)
            {
                ShapeGuest(await GuestViewAsync(i), guestSample?.Invoke(i) ?? sample);
            }
            await SeeAsync(may, pushed);
            return control;
        }

        private static bool Is(JsonElement quiz, string stage, string? phase, int revealed, int? question)
            => quiz.GetProperty("stage").GetString() == stage
                && quiz.GetProperty("phase").GetString() == phase
                && quiz.GetProperty("revealed").GetInt32() == revealed
                && (question is null || quiz.GetProperty("question").GetInt32() == question);

        private async Task PressAsync(string route, int question)
        {
            using var response = await _owner.PostAsJsonAsync($"/api/decks/{Deck}/quiz/{QUIZ}/{route}", new { run = _run, question });
            response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        }

        private static JsonElement Action(string name)
        {
            using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "quiz-actions.json")));
            return document.RootElement.GetProperty(name).Clone();
        }

        private JsonElement Sample(string state, string message) => _samples.GetProperty("states").GetProperty(state).GetProperty(message);

        private void Shape(JsonElement actual, string state, string message, JsonShapeOptions options)
            => JsonShape.AssertMatches(actual, Sample(state, message), $"{state}.{message}", options);

        // The room's Q&A and language are not the quiz's: the samples leave them out, and here they are taken as sent.
        private void ShapeState(JsonElement actual, string state)
        {
            var sample = JsonNode.Parse(Sample(state, "audienceState").GetRawText())!;
            foreach (var other in new[] { "room", "language" })
            {
                sample[other] = JsonNode.Parse(actual.GetProperty(other).GetRawText());
            }
            var options = ScreenShapes.QuizAudienceState;
            var nullable = options.NullablePaths.ToList();
            JsonShape.AssertMatches(actual, JsonSerializer.SerializeToElement(sample), $"{state}.audienceState",
                new JsonShapeOptions { NullablePaths = nullable, OpaquePaths = [.. options.OpaquePaths, "room", "language"] });
        }

        // A state's sample of a guest's view leaves null what that moment doesn't tell, and a guest who already has points
        // or an answer has them there too. So the guest's own two parts are checked against samples that fill them; which of
        // them must be null is the privacy test's and the expected numbers' to say.
        private JsonElement GuestSample(string state)
        {
            var sample = JsonNode.Parse(Sample(state, "guestView").GetRawText())!;
            var own = JsonNode.Parse(Sample("boardUp", "guestView").GetProperty("quiz").GetRawText())!;
            var sent = Sample("shownRight", "guestView");
            own["answer"] = JsonNode.Parse(sent.GetProperty("quiz").GetProperty("answer").GetRawText());
            sample["quiz"] = own;
            sample["mine"] = JsonNode.Parse(sent.GetProperty("mine").GetRawText());
            return JsonSerializer.SerializeToElement(sample);
        }

        private void ShapeGuest(JsonElement actual, string state)
            => JsonShape.AssertMatches(actual, GuestSample(state), $"{state}.guestView", ScreenShapes.QuizGuestView);

        private void ShapeLate(JsonElement actual)
        {
            var sample = JsonNode.Parse(_samples.GetProperty("answer").GetProperty("late").GetRawText())!;
            sample["current"]!["quiz"] = JsonNode.Parse(GuestSample("closedNotAnswered").GetProperty("quiz").GetRawText());
            sample["current"]!["mine"] = JsonNode.Parse(GuestSample("closedNotAnswered").GetProperty("mine").GetRawText());
            // Sent in the half second before the close, so the question is still open and has its clock.
            sample["current"]!["activity"]!["clock"] = JsonNode.Parse(Sample("open", "guestView").GetProperty("activity").GetProperty("clock").GetRawText());
            var nullable = ScreenShapes.QuizGuestView.NullablePaths.Select(path => "current." + path).ToList();
            JsonShape.AssertMatches(actual, JsonSerializer.SerializeToElement(sample), "answer.late", new JsonShapeOptions { NullablePaths = nullable });
        }

        private static async Task<JsonElement> ReadAsync(HttpResponseMessage response, HttpStatusCode expected)
        {
            response.StatusCode.ShouldBe(expected, await response.Content.ReadAsStringAsync());
            return await response.Content.ReadFromJsonAsync<JsonElement>();
        }
    }

    // Searches everything a phone is sent for what it may not know (C10): the pushes of a guest who stays, and at every
    // moment what a guest who joins then, one who reconnects and one who reads Thai are sent.
    private sealed class Privacy(Talk talk)
    {
        private const int STAYS = 0;
        private const int RECONNECTS = 1;

        private static readonly string[][] _questions =
        [
            ["What do you do first when a deploy breaks the site?", "ONE-THAI-TEXT"],
            ["An alert that needs no action should be deleted.", "TWO-THAI-TEXT"],
            ["Who do you page when the database is full?", "THREE-THAI-TEXT"],
        ];

        private static readonly string[][] _options =
        [
            ["Find out who wrote it", "Roll it back", "Fix it forward", "Wait and watch", "ONE-THAI-OPT"],
            [],
            ["The whole team", "Whoever is on call", "THREE-THAI-OPT"],
        ];

        // Keys that only the presenter's view or a tally has: none may reach a phone with a value.
        private static readonly string[] _forbiddenKeys = ["control", "counts", "tally", "gotRight", "wall", "board", "podium", "playing", "lead"];

        private static readonly string[] _ownResults = ["points", "place", "moved", "right", "timeMs", "gained"];

        private May _now = new();

        public int Moments { get; private set; }

        public async Task TranslateAsync()
        {
            var translations = new TranslationRowSeed(talk.Phones.Services);
            await translations.SettingsAsync(talk.Deck, true, "en", "th");
            var lines = new Dictionary<string, (string Text, string From)>
            {
                ["/questions/0/question"] = (_questions[0][1], _questions[0][0]),
                ["/questions/0/options/0"] = (_options[0][4], _options[0][0]),
                ["/questions/1/question"] = (_questions[1][1], _questions[1][0]),
                ["/questions/2/question"] = (_questions[2][1], _questions[2][0]),
                ["/questions/2/options/0"] = (_options[2][2], _options[2][0]),
            };
            await translations.LinesAsync(talk.Deck, Talk.QUIZ,
                new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>> { ["th"] = lines });
        }

        // A body one of the talk's own guests read between two moments, such as an answer's.
        public void CheckOne(int guest, JsonElement body) => Problems(body, _now, _names[guest]).ShouldBeEmpty($"{_names[guest]}, {_now}");

        public async Task CheckAsync(May may, IReadOnlyList<JsonElement> pushed)
        {
            var before = _now;
            _now = may;
            var at = $"moment {++Moments}, {may}";
            // What was pushed on the way here may be of the moment before.
            foreach (var frame in pushed)
            {
                frame.GetProperty("type").GetString().ShouldNotBe("pollTally", at);
                var later = Problems(frame, may, _names[STAYS]);
                if (later.Count > 0)
                {
                    Problems(frame, before, _names[STAYS]).ShouldBeEmpty($"{at}, push: {string.Join("; ", later)}");
                }
            }

            var everyone = await NamesAsync();
            await talk.ReconnectAsync(RECONNECTS);
            await ReadAllAsync(talk.Guests[RECONNECTS], may, "", everyone, $"{at}, reconnected");
            await using (var late = await GuestClient.ConnectAsync(talk.Phones))
            {
                await ReadAllAsync(late, may, "", everyone, $"{at}, late joiner");
            }
            await using (var thai = await GuestClient.ConnectAsync(talk.Phones))
            {
                await ReadAllAsync(thai, may, "th", everyone, $"{at}, Thai");
            }

            for (var i = 0; i < _names.Length; i++)
            {
                var own = await talk.GuestViewAsync(i);
                Problems(own, may, _names[i]).ShouldBeEmpty($"{at}, {_names[i]}");
                if (may.Results)
                {
                    own.GetProperty("quiz").GetProperty("points").ValueKind.ShouldBe(JsonValueKind.Number, at);
                }
            }
        }

        // Every body this guest can be sent now, then a refused answer.
        private async Task ReadAllAsync(GuestClient guest, May may, string language, IReadOnlyList<string> everyone, string at)
        {
            var prefix = language.Length == 0 ? "" : "/" + language;
            var state = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", talk.Code);
            if (language.Length > 0)
            {
                state = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", talk.Code, language);
            }
            var view = await ReadAsync(await guest.GetPathAsync($"{prefix}/api/join/{talk.Code}/poll"));
            var joined = await ReadAsync(await guest.GetPathAsync($"{prefix}/api/join/{talk.Code}"));
            var answer = new { round = Guid.NewGuid().ToString(), picks = new[] { 0 }, revision = 0 };
            var refused = await ReadAsync(await guest.PutPathAsync($"{prefix}/api/join/{talk.Code}/poll/answer", answer));
            refused.GetProperty("error").GetString().ShouldNotBeNullOrEmpty(at);

            var own = view.GetProperty("quiz").GetProperty("name").GetString();
            var others = everyone.Where(name => name != own).ToList();
            others.ShouldNotBeEmpty(at);
            foreach (var body in new[] { state, view, joined, refused })
            {
                Problems(body, may, own).ShouldBeEmpty(at);
                var text = body.GetRawText();
                foreach (var other in others)
                {
                    text.ShouldNotContain($"\"{other}\"", customMessage: at);
                }
            }
            // What may be seen is there, so the search looks in the right place.
            var all = state.GetRawText() + view.GetRawText();
            if (may.Question is { } number)
            {
                all.ShouldContain(_questions[number - 1][language.Length == 0 ? 0 : 1], customMessage: at);
                if (may.Options && _options[number - 1].Length > 0)
                {
                    all.ShouldContain(_options[number - 1][1], customMessage: at);
                }
            }
            if (may.Correct)
            {
                Found(view, "correct").ShouldNotBeEmpty(at);
            }
        }

        private static List<string> Problems(JsonElement body, May may, string? own)
        {
            var problems = new List<string>();
            var text = body.GetRawText();
            problems.AddRange(_names.Where(name => name != own && text.Contains($"\"{name}\"")).Select(name => $"the name {name}"));
            for (var index = 0; index < _questions.Length; index++)
            {
                var shown = may.Question == index + 1;
                problems.AddRange((shown ? [] : _questions[index]).Where(text.Contains));
                problems.AddRange((shown && may.Options ? [] : _options[index]).Where(text.Contains));
            }
            IEnumerable<string> keys = may.Correct ? _forbiddenKeys : [.. _forbiddenKeys, "correct"];
            if (!may.Results)
            {
                keys = [.. keys, .. _ownResults];
            }
            problems.AddRange(keys.Where(key => Found(body, key).Any()).Select(key => $"a value under {key}"));
            return problems;
        }

        private async Task<IReadOnlyList<string>> NamesAsync()
        {
            await using var scope = talk.Phones.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            return await db.QuizPlayers.AsNoTracking()
                .Where(p => db.AudienceSessions.Any(s => s.Id == p.SessionId && s.DeckId == talk.Deck))
                .Select(p => p.Name)
                .ToListAsync();
        }

        private static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
        {
            using (response)
            {
                return await response.Content.ReadFromJsonAsync<JsonElement>();
            }
        }

        // Every value under this key, at any depth, that isn't null.
        private static IEnumerable<JsonElement> Found(JsonElement element, string key) => element.ValueKind switch
        {
            JsonValueKind.Object => element.EnumerateObject().SelectMany(p =>
                p.NameEquals(key) && p.Value.ValueKind != JsonValueKind.Null ? [p.Value] : Found(p.Value, key)),
            JsonValueKind.Array => element.EnumerateArray().SelectMany(item => Found(item, key)),
            _ => [],
        };
    }
}
