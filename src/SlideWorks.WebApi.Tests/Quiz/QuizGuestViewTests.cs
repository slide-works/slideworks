using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.Quiz;

// A guest's own part of a quiz (C10), read as their phone reads it: GET /api/join/{code}/poll. Running the quiz is faked,
// so the rows are written here; the standings are the real ones. LiveQuiz's steps: 1 question 1, 2 its leaderboard,
// 3 question 2, 5 to 8 the winners with 0 to 3 places shown. On question 1 option 0 is right.
[TestFixture]
[CancelAfter(120000)]
public class QuizGuestViewTests : PollTestFixture
{
    private static readonly string[] _hidden = ["points", "place", "moved", "right", "timeMs", "gained"];

    private readonly SqlCommandCounter _commands = new();

    private Func<Task>? _whileTheStandingsAreRead;

    private Func<Task>? _afterTheStandingsAreRead;

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeQuizRounds.AddTo(services);
        _commands.AddTo(services);
        services.AddSingleton<QuizBoards>().AddSingleton<IQuizBoards>(provider => new HookedBoards(provider.GetRequiredService<QuizBoards>(), this));
    }

    // Its looks for due rounds would be counted with a guest's reads. The tests here run every step themselves.
    [OneTimeSetUp]
    public Task StopTheDeadlineLoop() => Factory.Services.GetRequiredService<RoundDeadlines>().StopAsync(CancellationToken.None);

    [Test]
    public async Task View_BeforeTheAnswerIsShown_ShouldHaveNoPoints()
    {
        var quiz = await QuizAsync();
        await using var guest = await GuestAsync(quiz, "Ploy");
        await quiz.RunStepAsync(1);
        await NoneAsync(quiz, guest);
        var round = await quiz.Seed.OpenAsync(quiz.Run, 1);
        await quiz.Seed.AnswerAsync(round.Id, guest.GuestId, 0, 2000);

        var open = await NoneAsync(quiz, guest);
        await quiz.Seed.CloseAsync(round.Id);
        var closed = await NoneAsync(quiz, guest);
        await quiz.ShowAsync(round.Id, Clock.GetUtcNow());
        var shown = await ReadAsync(quiz, guest);

        foreach (var view in new[] { open, closed, shown })
        {
            view.GetProperty("mine").GetProperty("elapsedMs").GetInt32().ShouldBe(2000);
            view.GetProperty("quiz").GetProperty("answer").GetProperty("pick").GetInt32().ShouldBe(0);
            view.GetProperty("tally").ValueKind.ShouldBe(JsonValueKind.Null);
        }
        closed.GetProperty("activity").GetProperty("correct").ValueKind.ShouldBe(JsonValueKind.Null);
        var mine = shown.GetProperty("quiz");
        mine.GetProperty("points").GetInt32().ShouldBe(900);
        mine.GetProperty("gained").GetInt32().ShouldBe(900);
        mine.GetProperty("right").GetInt32().ShouldBe(1);
        mine.GetProperty("place").GetInt32().ShouldBe(1);
        mine.GetProperty("timeMs").GetInt32().ShouldBe(2000);
        mine.GetProperty("moved").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task View_WhenTheNextQuestionClosedUnshown_ShouldHaveNoPointsOfEither()
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        await quiz.RunStepAsync(3);
        var second = await quiz.Seed.OpenAsync(quiz.Run, 2);
        (await ReadAsync(quiz, guest)).GetProperty("quiz").GetProperty("points").GetInt32().ShouldBe(900);

        await quiz.Seed.CloseAsync(second.Id);

        await NoneAsync(quiz, guest);
    }

    [Test]
    public async Task View_OnALeaderboard_ShouldHaveThePlaceThoughTheAnswerWasNeverShown()
    {
        var (quiz, guest) = await PlayedAsync(shown: false);
        await using var _ = guest;
        await NoneAsync(quiz, guest);

        await quiz.RunStepAsync(2);

        (await ReadAsync(quiz, guest)).GetProperty("quiz").GetProperty("place").GetInt32().ShouldBe(1);
    }

    [TestCase(5)]
    [TestCase(6)]
    [TestCase(7)]
    public async Task View_WhileWinnersAreRevealed_ShouldHaveNoPlace(int step)
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        (await ReadAsync(quiz, guest)).GetProperty("quiz").GetProperty("place").GetInt32().ShouldBe(1);

        await quiz.RunStepAsync(step);

        var view = await NoneAsync(quiz, guest);
        view.GetProperty("quiz").GetProperty("of").GetInt32().ShouldBe(2);
        view.GetProperty("quiz").GetProperty("name").GetString().ShouldBe("Ploy");
    }

    [Test]
    public async Task View_AfterTheLastReveal_ShouldHaveThePlace()
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;

        await quiz.RunStepAsync(8);

        var mine = (await ReadAsync(quiz, guest)).GetProperty("quiz");
        mine.GetProperty("place").GetInt32().ShouldBe(1);
        mine.GetProperty("points").GetInt32().ShouldBe(900);
        mine.GetProperty("of").GetInt32().ShouldBe(2);
        mine.GetProperty("answer").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task View_WhenAQuestionClosesWhileTheStandingsAreRead_ShouldHaveNoPoints()
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        await quiz.RunStepAsync(3);
        var second = await quiz.Seed.OpenAsync(quiz.Run, 2);
        _whileTheStandingsAreRead = async () =>
        {
            _whileTheStandingsAreRead = null;
            await quiz.Seed.CloseAsync(second.Id);
        };

        await NoneAsync(quiz, guest);

        _whileTheStandingsAreRead.ShouldBeNull();
    }

    // The presenter moves on, and the next question opens and closes, within one read of a leaderboard or the winners.
    [TestCase(2)]
    [TestCase(8)]
    public async Task View_WhenTheNextQuestionRunsWhileABoardIsRead_ShouldHaveNoPoints(int step)
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        await quiz.RunStepAsync(step);
        _whileTheStandingsAreRead = async () =>
        {
            _whileTheStandingsAreRead = null;
            await quiz.RunStepAsync(3);
            var second = await quiz.Seed.OpenAsync(quiz.Run, 2);
            await quiz.Seed.AnswerAsync(second.Id, guest.GuestId, 1, 1000);
            await quiz.Seed.CloseAsync(second.Id);
        };

        await NoneAsync(quiz, guest);

        _whileTheStandingsAreRead.ShouldBeNull();
    }

    // The open question closes, so the standings count it, and a replay opens before they are checked again.
    [Test]
    public async Task View_WhenAQuestionClosesAndIsReplayedWithinOneRead_ShouldHaveNoPoints()
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        await quiz.RunStepAsync(3);
        var second = await quiz.Seed.OpenAsync(quiz.Run, 2);
        await quiz.Seed.AnswerAsync(second.Id, guest.GuestId, 1, 1000);
        _whileTheStandingsAreRead = async () =>
        {
            _whileTheStandingsAreRead = null;
            await quiz.Seed.CloseAsync(second.Id);
        };
        _afterTheStandingsAreRead = async () =>
        {
            _afterTheStandingsAreRead = null;
            await quiz.Seed.OpenAsync(quiz.Run, 2);
        };

        await NoneAsync(quiz, guest);

        _afterTheStandingsAreRead.ShouldBeNull();
    }

    [Test]
    public async Task View_OnAQuestionThatIsNotTheLastCounted_ShouldHaveNoGain()
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        await quiz.RunStepAsync(3);
        var second = await quiz.Seed.OpenAsync(quiz.Run, 2);
        var open = (await ReadAsync(quiz, guest)).GetProperty("quiz");
        await quiz.Seed.CloseAsync(second.Id, shown: true);
        // As closing does: the standings are worked out again.
        await RaiseAsync(quiz);
        var shown = (await ReadAsync(quiz, guest)).GetProperty("quiz");

        await quiz.RunStepAsync(1);
        var steppedBack = (await ReadAsync(quiz, guest)).GetProperty("quiz");

        open.GetProperty("gained").ValueKind.ShouldBe(JsonValueKind.Null);
        shown.GetProperty("gained").GetInt32().ShouldBe(0);
        steppedBack.GetProperty("gained").ValueKind.ShouldBe(JsonValueKind.Null);
        steppedBack.GetProperty("points").GetInt32().ShouldBe(900);
    }

    [Test]
    public async Task View_WhenTheGuestHasNoName_ShouldGiveOne()
    {
        var quiz = await QuizAsync();
        await using var guest = await GuestAsync(quiz, name: null);
        var start = (await ReadAsync(quiz, guest)).GetProperty("quiz");
        start.GetProperty("name").ValueKind.ShouldBe(JsonValueKind.Null);
        start.GetProperty("of").GetInt32().ShouldBe(0);
        await quiz.RunStepAsync(1);

        var mine = (await ReadAsync(quiz, guest)).GetProperty("quiz");
        var again = (await ReadAsync(quiz, guest)).GetProperty("quiz");

        mine.GetProperty("name").GetString().ShouldNotBeNullOrEmpty();
        mine.GetProperty("assigned").GetBoolean().ShouldBeTrue();
        mine.GetProperty("fromQuestion").GetInt32().ShouldBe(1);
        again.GetProperty("name").GetString().ShouldBe(mine.GetProperty("name").GetString());
        again.GetProperty("of").GetInt32().ShouldBe(1);
    }

    [TestCase(2)]
    [TestCase(5)]
    public async Task View_WhenSomeoneWithNoNameArrivesOnABoardOrTheWinners_ShouldNameThemForNoQuestion(int step)
    {
        var quiz = await QuizAsync();
        await using var guest = await GuestAsync(quiz, name: null);
        await quiz.RunStepAsync(step);

        var mine = (await ReadAsync(quiz, guest)).GetProperty("quiz");

        mine.GetProperty("name").GetString().ShouldNotBeNullOrEmpty();
        mine.GetProperty("fromQuestion").ValueKind.ShouldBe(JsonValueKind.Null);
        mine.GetProperty("of").GetInt32().ShouldBe(1);
    }

    [Test]
    public async Task View_WhenSomeoneJoinsWhileTheBoardIsOn_ShouldPlaceThemLastWithNothing()
    {
        var (quiz, first) = await PlayedAsync();
        await using var _ = first;
        await quiz.RunStepAsync(2);
        await ReadAsync(quiz, first);
        await using var late = await GuestAsync(quiz, "Aiko");

        var mine = (await ReadAsync(quiz, late)).GetProperty("quiz");

        mine.GetProperty("points").GetInt32().ShouldBe(0);
        mine.GetProperty("place").GetInt32().ShouldBe(2);
        mine.GetProperty("of").GetInt32().ShouldBe(3);
    }

    [Test]
    public async Task View_WhenTheGuestLeftAndCameBack_ShouldBeTheirs()
    {
        var (quiz, guest) = await PlayedAsync();
        var before = (await ReadAsync(quiz, guest)).GetProperty("quiz").GetRawText();
        await guest.DisposeAsync();

        await using var back = await GuestClient.ConnectAsync(Factory, guestId: guest.GuestId);

        (await ReadAsync(quiz, back)).GetProperty("quiz").GetRawText().ShouldBe(before);
    }

    [Test]
    public async Task View_WhenTheQuizRunsAgain_ShouldStartAtNothing()
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        await ReadAsync(quiz, guest);

        await quiz.Seed.RunAsync(quiz.Deck.SlideId, quiz.Deck.SessionId, number: 2);

        var view = await NoneAsync(quiz, guest);
        view.GetProperty("quiz").GetProperty("name").GetString().ShouldBe("Ploy");
        view.GetProperty("mine").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    // The presenter's board and each phone are asked for the same moment, ties included.
    [TestCase(QuizScoringMode.Speed)]
    [TestCase(QuizScoringMode.Accuracy)]
    public async Task View_OnALeaderboard_ShouldAgreeWithThePresenterOnEveryPlace(QuizScoringMode scoring)
    {
        var quiz = await QuizAsync();
        await quiz.ScoringAsync(scoring);
        await using var ploy = await GuestAsync(quiz, "Ploy");
        await using var noor = await GuestAsync(quiz, "Noor");
        await using var aiko = await GuestAsync(quiz, "Aiko");
        var guests = new Dictionary<string, GuestClient> { ["Ploy"] = ploy, ["Noor"] = noor, ["Aiko"] = aiko };
        var round = await quiz.Seed.OpenAsync(quiz.Run, 1);
        await quiz.Seed.AnswerAsync(round.Id, ploy.GuestId, 0, 2000);
        await quiz.Seed.AnswerAsync(round.Id, noor.GuestId, 0, 2000);
        await quiz.Seed.CloseAsync(round.Id);
        await quiz.RunStepAsync(2);

        var control = await (await Client.GetAsync($"/api/decks/{quiz.Deck.DeckId}/polls/{quiz.Deck.Slide}")).Content.ReadFromJsonAsync<JsonElement>();

        var rows = control.GetProperty("quiz").GetProperty("board").GetProperty("rows").EnumerateArray().ToList();
        rows.Select(row => row.GetProperty("place").GetInt32()).ShouldBe([1, 1, 3]);
        foreach (var row in rows)
        {
            var mine = (await ReadAsync(quiz, guests[row.GetProperty("name").GetString()!])).GetProperty("quiz");
            foreach (var field in new[] { "place", "points", "right", "timeMs" })
            {
                mine.GetProperty(field).GetInt32().ShouldBe(row.GetProperty(field).GetInt32(), field);
            }
        }
    }

    [Test]
    public async Task View_ShouldSayNothingOfAnotherPlayer()
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        await quiz.RunStepAsync(8);

        var text = (await ReadAsync(quiz, guest)).GetRawText();

        text.ShouldContain("Ploy");
        text.ShouldNotContain("OTHER-NAME");
    }

    // However many play, a read takes the same commands: none per player.
    [Test]
    public async Task View_ShouldCostTheSameFewReadsHoweverManyPlay()
    {
        var (quiz, guest) = await PlayedAsync();
        await using var _ = guest;
        await ReadAsync(quiz, guest);
        _commands.Reset();
        await ReadAsync(quiz, guest);
        var two = _commands.Count;
        for (var index = 0; index < 50; index++)
        {
            await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, $"crowd-{index}", $"Crowd {index}");
        }
        await ReadAsync(quiz, guest);
        _commands.Reset();

        await ReadAsync(quiz, guest);

        _commands.Count.ShouldBe(two);
        // The guest's part: their name, the shown check twice, the run's version and their answer.
        _commands.Texts.Count(text => text.Contains("\"QuizPlayers\"", StringComparison.Ordinal)).ShouldBe(2);
        _commands.Texts.ShouldNotContain(text => text.Contains("INSERT", StringComparison.Ordinal) || text.Contains("UPDATE", StringComparison.Ordinal));
    }

    private async Task RaiseAsync(LiveQuiz quiz)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.QuizRuns.Where(r => r.Id == quiz.Run.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.Revision, r => r.Revision + 1));
    }

    private async Task<LiveQuiz> QuizAsync() => await LiveQuiz.CreateAsync(Factory.Services, await SeedPollAsync());

    private async Task<GuestClient> GuestAsync(LiveQuiz quiz, string? name)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", quiz.Deck.Code);
        if (name is not null)
        {
            await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, guest.GuestId, name);
        }
        return guest;
    }

    // Question 1 on screen and closed, with its answer shown unless told not to: Ploy, the guest, was right in 2 s and one
    // other was wrong.
    private async Task<(LiveQuiz Quiz, GuestClient Guest)> PlayedAsync(bool shown = true)
    {
        var quiz = await QuizAsync();
        var guest = await GuestAsync(quiz, "Ploy");
        await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "other", "OTHER-NAME");
        await quiz.RunStepAsync(1);
        var round = await quiz.Seed.OpenAsync(quiz.Run, 1);
        await quiz.Seed.AnswerAsync(round.Id, guest.GuestId, 0, 2000);
        await quiz.Seed.AnswerAsync(round.Id, "other", 1, 1000);
        await quiz.Seed.CloseAsync(round.Id, shown);
        return (quiz, guest);
    }

    // The view, after checking that it tells no points, place, right or wrong.
    private static async Task<JsonElement> NoneAsync(LiveQuiz quiz, GuestClient guest)
    {
        var view = await ReadAsync(quiz, guest);
        foreach (var field in _hidden)
        {
            view.GetProperty("quiz").GetProperty(field).ValueKind.ShouldBe(JsonValueKind.Null, field);
        }
        return view;
    }

    private static async Task<JsonElement> ReadAsync(LiveQuiz quiz, GuestClient guest)
    {
        var response = await guest.GetPollAsync(quiz.Deck.Code);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private sealed class HookedBoards(IQuizBoards inner, QuizGuestViewTests test) : IQuizBoards
    {
        public async Task<IReadOnlyList<QuizStanding>> OfAsync(Guid runId)
        {
            if (test._whileTheStandingsAreRead is { } during)
            {
                await during();
            }
            var standings = await inner.OfAsync(runId);
            if (test._afterTheStandingsAreRead is { } after)
            {
                await after();
            }
            return standings;
        }
    }
}
