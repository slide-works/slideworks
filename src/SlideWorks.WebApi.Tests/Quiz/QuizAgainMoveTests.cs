using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Quiz;

// Play again moves the presentation from the winners to the quiz's start (C7), through the route, the hub, the real registry
// and the arrival rule. The deck is a quote (slide 1), the quiz (slide 2, QuizRowSeed.SLOTS: steps 5 to 8 are the winners)
// and a quote (slide 3), given as many steps as the quiz so that a step number alone doesn't say it is the winners.
[TestFixture]
[CancelAfter(60000)]
public class QuizAgainMoveTests : ApiTestFixture
{
    private const int QUIZ = 2;
    private const int AFTER = 3;
    private const int WINNERS = 5;
    private const int LAST_STEP = 8;

    private readonly List<PresentationStates> _connections = [];
    private CapturingLoggerProvider _log = null!;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        _log = CapturingLoggerProvider.Replace<QuizRounds>(services);
        services.AddSingleton<Presentations>().AddSingleton<ReplacingPresentations>()
            .AddSingleton<IPresentations>(provider => provider.GetRequiredService<ReplacingPresentations>());
    };

    private ReplacingPresentations Registry => Factory.Services.GetRequiredService<ReplacingPresentations>();

    [TearDown]
    public async Task DisconnectAsync()
    {
        Registry.BeforeToRestartedQuizAsync = null;
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [TestCase(WINNERS)]
    [TestCase(LAST_STEP)]
    public async Task Again_OnTheWinners_ShouldTakeTheBigScreenAndThePresenterToTheStart(int step)
    {
        var (deck, presenter) = await LiveQuizAsync();
        var screen = await ConnectAsync(deck, "k-2", "audience");
        await ToWinnersAsync(presenter, deck, step);
        var before = (await StateAsync(deck)).Seq;

        var status = await AgainAsync(Client, deck, await RunIdAsync(deck));

        status.ShouldBe(HttpStatusCode.OK);
        (await NextAfterAsync(presenter, before)).ShouldBe((QUIZ, 0));
        (await NextAfterAsync(screen, before)).ShouldBe((QUIZ, 0));
        (await RunsAsync(deck)).ShouldBe([(1, step), (2, 0)]);
        (await RoundsAsync(deck)).ShouldBe(0);
    }

    // The presenter moves on after the new run is committed and before the presentation is moved. On the slide after, to a
    // step number that is a winners step of the quiz.
    [TestCase(AFTER, WINNERS)]
    [TestCase(QUIZ, 4)]
    public async Task Again_WhenThePresenterMovedSince_ShouldLeaveThemThere(int slide, int step)
    {
        var (deck, presenter) = await LiveQuizAsync();
        await ToWinnersAsync(presenter, deck, WINNERS);
        var moves = 0;
        Registry.BeforeToRestartedQuizAsync = async _ =>
        {
            await MoveAsync(presenter, deck, slide, step);
            moves++;
        };

        var status = await AgainAsync(Client, deck, await RunIdAsync(deck));

        status.ShouldBe(HttpStatusCode.OK);
        moves.ShouldBe(1);
        (await PositionAsync(deck)).ShouldBe((slide, step));
    }

    [Test]
    public async Task Again_WhenTheDeckIsNotLive_ShouldBeRefusedAndMoveNothing()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await ToWinnersAsync(presenter, deck, WINNERS);
        var run = await RunIdAsync(deck);
        (await Client.DeleteAsync($"/api/decks/{deck}/live")).EnsureSuccessStatusCode();

        var status = await AgainAsync(Client, deck, run);

        status.ShouldBe(HttpStatusCode.Conflict);
        (await PositionAsync(deck)).ShouldBe((QUIZ, WINNERS));
        (await RunsAsync(deck)).ShouldBe([(1, WINNERS)]);
    }

    [Test]
    public async Task Again_WhenTheMoveFails_ShouldStillStartTheNewRunAndLogIt()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await ToWinnersAsync(presenter, deck, WINNERS);
        Registry.BeforeToRestartedQuizAsync = _ => throw new InvalidOperationException("The registry is down.");

        var status = await AgainAsync(Client, deck, await RunIdAsync(deck));

        status.ShouldBe(HttpStatusCode.OK);
        (await RunsAsync(deck)).ShouldBe([(1, WINNERS), (2, 0)]);
        (await PositionAsync(deck)).ShouldBe((QUIZ, WINNERS));
        _log.Lines.ShouldContain(line => line.Contains($"Moving deck {deck} to the start of the quiz") && line.Contains("The registry is down."));
    }

    [Test]
    public async Task Again_TwiceAtOnce_ShouldMakeOneNewRun()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await ToWinnersAsync(presenter, deck, WINNERS);
        var run = await RunIdAsync(deck);

        var statuses = await Task.WhenAll(AgainAsync(Client, deck, run), AgainAsync(Client, deck, run));

        statuses.Order().ShouldBe([HttpStatusCode.OK, HttpStatusCode.Conflict]);
        (await RunsAsync(deck)).ShouldBe([(1, WINNERS), (2, 0)]);
        (await PositionAsync(deck)).ShouldBe((QUIZ, 0));
    }

    [Test]
    public async Task Again_WhenTheClientThenMovesToTheStart_ShouldChangeNothing()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await ToWinnersAsync(presenter, deck, WINNERS);
        (await AgainAsync(Client, deck, await RunIdAsync(deck))).ShouldBe(HttpStatusCode.OK);
        var moved = await RunIdAsync(deck);

        var own = await MoveAsync(presenter, deck, QUIZ, 0);

        own.ShouldBe((QUIZ, 0));
        (await RunIdAsync(deck)).ShouldBe(moved);
        (await RunsAsync(deck)).ShouldBe([(1, WINNERS), (2, 0)]);
        (await RoundsAsync(deck)).ShouldBe(0);
    }

    // The move that reached the winners, pressed twice or sent by a second device before it heard of Play again: a move
    // inside the quiz, and ← from the slide after, which sent the last step and landed where the quiz was left.
    [TestCase(false)]
    [TestCase(true)]
    public async Task Update_WhenAMoveToTheWinnersComesAgainAfterPlayAgain_ShouldStayAtTheStart(bool entering)
    {
        var (deck, presenter) = await LiveQuizAsync();
        await ToWinnersAsync(presenter, deck, WINNERS);
        var sent = WINNERS;
        if (entering)
        {
            await MoveAsync(presenter, deck, AFTER, 0);
            (await MoveAsync(presenter, deck, QUIZ, LAST_STEP)).ShouldBe((QUIZ, WINNERS));
            sent = LAST_STEP;
        }
        (await AgainAsync(Client, deck, await RunIdAsync(deck))).ShouldBe(HttpStatusCode.OK);

        var again = await MoveAsync(presenter, deck, QUIZ, sent);
        var runStep = (await RunsAsync(deck))[^1].Step;
        Clock.Advance(Presentations.SAME_ENTRY);
        var later = await MoveAsync(presenter, deck, QUIZ, sent);

        again.ShouldBe((QUIZ, 0));
        runStep.ShouldBe(0);
        later.ShouldBe((QUIZ, sent));
    }

    // Two servers, one live store: the presenter is on the first, the second plays again and takes the repeat.
    [Test]
    public async Task Again_OnAnotherServer_ShouldTakeThePresenterToTheStart()
    {
        await using var pods = await TwoInstances.StartAsync(Clock);
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, SignedInAs);
        using var owner = pods.A.ClientFor(SignedInAs);
        using var other = pods.B.ClientFor(SignedInAs);
        var deck = await DeckAsync(agent, pods.A.Services);
        (await owner.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();
        await using var first = await PresentationStates.ConnectAsync(pods.A.Factory, SignedInAs);
        await using var second = await PresentationStates.ConnectAsync(pods.B.Factory, SignedInAs);
        await first.JoinAsync(deck, "k-1");
        await second.JoinAsync(deck, "k-2");
        await ToWinnersAsync(first, deck, WINNERS);
        var run = await RunIdAsync(deck, pods.A.Services);
        var before = (await StateAsync(deck, pods.A.Services)).Seq;

        var status = await AgainAsync(other, deck, run);
        var seen = await NextAfterAsync(first, before);
        var repeat = await MoveAsync(second, deck, QUIZ, WINNERS);

        status.ShouldBe(HttpStatusCode.OK);
        seen.ShouldBe((QUIZ, 0));
        repeat.ShouldBe((QUIZ, 0));
        (await RunsAsync(deck, pods.A.Services)).ShouldBe([(1, WINNERS), (2, 0)]);
    }

    private async Task<(string Deck, PresentationStates Presenter)> LiveQuizAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckAsync(agent, Factory.Services);
        (await Client.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();
        return (deck, await ConnectAsync(deck, "k-1"));
    }

    private static async Task<string> DeckAsync(McpTestClient agent, IServiceProvider services)
    {
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deck, "Small batches ship sooner");
        await DeckSeed.AddQuoteAsync(agent, deck, "Review is a gift");
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it");
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slideId = await db.Slides.Where(s => s.DeckId == deck && s.Position == QUIZ - 1).Select(s => s.Id).SingleAsync();
        await new QuizRowSeed(services).QuizAsync(slideId);
        await db.Slides.Where(s => s.DeckId == deck && (s.Position == QUIZ - 1 || s.Position == AFTER - 1))
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.Steps, LAST_STEP));
        return deck;
    }

    private async Task<PresentationStates> ConnectAsync(string deck, string clientId, string role = "presenter")
    {
        var connection = await PresentationStates.ConnectAsync(Factory, SignedInAs);
        _connections.Add(connection);
        await connection.JoinAsync(deck, clientId, role);
        return connection;
    }

    // Onto the quiz's start first, so that the run is made, then on to the winners.
    private static async Task ToWinnersAsync(PresentationStates presenter, string deck, int step)
    {
        await MoveAsync(presenter, deck, QUIZ, 0);
        (await MoveAsync(presenter, deck, QUIZ, step)).ShouldBe((QUIZ, step));
    }

    private static async Task<(int Slide, int Step)> MoveAsync(PresentationStates from, string deck, int slide, int step)
        => Position(await from.UpdateAsync(deck, slide, step));

    private static (int Slide, int Step) Position(JsonElement state) => (state.GetProperty("slide").GetInt32(), state.GetProperty("step").GetInt32());

    // The first state this connection was sent after the one numbered seq.
    private static async Task<(int Slide, int Step)> NextAfterAsync(PresentationStates to, long seq)
    {
        while (true)
        {
            var state = await to.NextAsync();
            if (state.GetProperty("seq").GetInt64() > seq)
            {
                return Position(state);
            }
        }
    }

    private static async Task<HttpStatusCode> AgainAsync(HttpClient client, string deck, Guid run)
    {
        using var response = await client.PostAsJsonAsync($"/api/decks/{deck}/quiz/{QUIZ}/again", new { run = run.ToString() });
        return response.StatusCode;
    }

    private async Task<PresentationState> StateAsync(string deck, IServiceProvider? services = null)
        => (await (services ?? Factory.Services).GetRequiredService<IPresentations>().GetAsync(deck))!;

    private async Task<(int Slide, int Step)> PositionAsync(string deck)
    {
        var state = await StateAsync(deck);
        return (state.Slide, state.Step);
    }

    private Task<Guid> RunIdAsync(string deck, IServiceProvider? services = null)
        => DbAsync(services, db => db.QuizRuns
            .Where(r => db.AudienceSessions.Any(s => s.Id == r.SessionId && s.DeckId == deck))
            .OrderByDescending(r => r.Number)
            .Select(r => r.Id)
            .FirstAsync());

    private Task<List<(int Number, int Step)>> RunsAsync(string deck, IServiceProvider? services = null)
        => DbAsync(services, async db => (await db.QuizRuns.AsNoTracking()
                .Where(r => db.AudienceSessions.Any(s => s.Id == r.SessionId && s.DeckId == deck))
                .OrderBy(r => r.Number)
                .ToListAsync())
            .Select(r => (r.Number, r.Step))
            .ToList());

    // The quiz rounds of the deck's sessions: none is made while the presenter stays off the questions.
    private Task<int> RoundsAsync(string deck)
        => DbAsync(null, db => db.PollRounds.CountAsync(r => r.Kind == PollKind.Quiz && db.AudienceSessions.Any(s => s.Id == r.SessionId && s.DeckId == deck)));

    private async Task<T> DbAsync<T>(IServiceProvider? services, Func<AppDbContext, Task<T>> read)
    {
        await using var scope = (services ?? Factory.Services).CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
