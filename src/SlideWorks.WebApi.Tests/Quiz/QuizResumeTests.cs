using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// Coming back to a quiz (C7), through the hub and the real registry, arrival rule and IQuizRounds: the run's step is the one
// the arrival saved, and a move from another slide onto the quiz lands on it. The deck is a quote (slide 1), the quiz
// (slide 2, QuizRowSeed.SLOTS, steps 0 to 8) and a quote (slide 3). IQuizResume is the real one behind a decorator that
// counts the reads, fails one, or holds one.
[TestFixture]
[CancelAfter(60000)]
public class QuizResumeTests : ApiTestFixture
{
    private const int QUIZ = 2;
    private const int AFTER = 3;
    private const int LAST_STEP = 8;

    private readonly Reads _reads = new();
    private readonly List<PresentationStates> _connections = [];

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddScoped<QuizResume>()
        .AddScoped<IQuizResume>(provider => new WatchedResume(provider.GetRequiredService<QuizResume>(), _reads));

    [TearDown]
    public async Task DisconnectAsync()
    {
        _reads.Fail = false;
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [Test]
    public async Task Update_WhenComingBackToAQuiz_ShouldLandOnItsStep()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, QUIZ, 4);
        await MoveAsync(presenter, deck, AFTER, 0);

        // ← from the slide after sends the quiz's last step; a jump from the overview sends 0.
        var back = await MoveAsync(presenter, deck, QUIZ, LAST_STEP);
        Clock.Advance(Presentations.SAME_ENTRY);
        await MoveAsync(presenter, deck, AFTER, 0);
        var jumped = await MoveAsync(presenter, deck, QUIZ, 0);

        back.ShouldBe((QUIZ, 4));
        jumped.ShouldBe((QUIZ, 4));
        (await RunStepAsync(deck)).ShouldBe(4);
    }

    [Test]
    public async Task Update_InsideTheQuiz_ShouldNotBeChanged()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, QUIZ, 4);

        var on = await MoveAsync(presenter, deck, QUIZ, 5);
        var backToStart = await MoveAsync(presenter, deck, QUIZ, 0);

        on.ShouldBe((QUIZ, 5));
        backToStart.ShouldBe((QUIZ, 0));
        (await RunStepAsync(deck)).ShouldBe(0);
    }

    [Test]
    public async Task Update_WhenTheQuizHasNoRunYet_ShouldLandOnItsStartScreen()
    {
        var (deck, presenter) = await LiveQuizAsync();

        // ← from the slide after sends the last step, the winners.
        await MoveAsync(presenter, deck, AFTER, 0);
        var back = await MoveAsync(presenter, deck, QUIZ, LAST_STEP);
        var run = await RunStepAsync(deck);

        back.ShouldBe((QUIZ, 0));
        run.ShouldBe(0);
    }

    [TestCase(1, 0)]
    [TestCase(3, 4)]
    public async Task Update_WhenJumpingOntoAQuizWithNoRun_ShouldLandOnItsStartScreen(int from, int sent)
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, from, 0);

        var entered = await MoveAsync(presenter, deck, QUIZ, sent);

        entered.ShouldBe((QUIZ, 0));
    }

    [Test]
    public async Task GoLive_WhenTheQuizIsAlreadyOnScreen_ShouldStartItAtItsStartScreen()
    {
        var (deck, presenter) = await LiveQuizAsync();
        (await Client.DeleteAsync($"/api/decks/{deck}/live")).EnsureSuccessStatusCode();
        await MoveAsync(presenter, deck, QUIZ, 4);

        (await Client.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();

        (await PositionAsync(deck)).ShouldBe((QUIZ, 0));
        (await DbAsync(db => db.QuizRuns.CountAsync(r => r.Step == 0 && db.AudienceSessions.Any(s => s.Id == r.SessionId && s.DeckId == deck && s.EndedAt == null)))).ShouldBe(1);
    }

    [Test]
    public async Task GoLive_WhenGoingLiveAgainOnTheWinners_ShouldStartAtTheStartScreen()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, QUIZ, LAST_STEP);
        (await Client.DeleteAsync($"/api/decks/{deck}/live")).EnsureSuccessStatusCode();

        (await Client.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();
        var position = await PositionAsync(deck);
        // A repeat Go live on a live deck moves nothing.
        await MoveAsync(presenter, deck, QUIZ, 4);
        (await Client.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();

        position.ShouldBe((QUIZ, 0));
        (await PositionAsync(deck)).ShouldBe((QUIZ, 4));
    }

    [Test]
    public async Task Update_WhenTheQuizIsTheLastSlide_ShouldLandOnItsStep()
    {
        var (deck, presenter) = await LiveQuizAsync(quiz: false);
        await MakeQuizAsync(deck, AFTER);
        await MoveAsync(presenter, deck, AFTER, 0);
        await MoveAsync(presenter, deck, AFTER, 4);
        await MoveAsync(presenter, deck, QUIZ, 0);

        var forward = await MoveAsync(presenter, deck, AFTER, 0);
        var on = await MoveAsync(presenter, deck, AFTER, 5);

        forward.ShouldBe((AFTER, 4));
        on.ShouldBe((AFTER, 5));
    }

    [Test]
    public async Task Update_WhenTheReadTakesTooLong_ShouldUseTheSentStep()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, QUIZ, 4);
        await MoveAsync(presenter, deck, AFTER, 0);
        var held = _reads.HoldNext();

        var move = MoveAsync(presenter, deck, QUIZ, 1);
        await held.EnteredAsync();
        Clock.Advance(Presentations.RESUME_LIMIT);
        var landed = await move;
        held.Release();

        landed.ShouldBe((QUIZ, 1));
    }

    // Two servers, one live store: the second knows the entry the first made, by the wall clock. Always on Postgres and Redis.
    [Test]
    public async Task Update_WhenTheSameMoveReachesAnotherServer_ShouldStayWhereTheQuizWasLeft()
    {
        await using var pods = await TwoInstances.StartAsync(Clock);
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, SignedInAs);
        using var owner = pods.A.ClientFor(SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deck, "Small batches ship sooner");
        await DeckSeed.AddQuoteAsync(agent, deck, "Review is a gift");
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it");
        await MakeQuizAsync(pods.A.Services, deck, QUIZ);
        (await owner.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();
        await using var first = await PresentationStates.ConnectAsync(pods.A.Factory, SignedInAs);
        await using var second = await PresentationStates.ConnectAsync(pods.B.Factory, SignedInAs);
        await first.JoinAsync(deck, "k-1");
        await second.JoinAsync(deck, "k-2");
        await MoveAsync(first, deck, QUIZ, 0);
        await MoveAsync(first, deck, QUIZ, 4);
        await MoveAsync(first, deck, AFTER, 0);

        await MoveAsync(first, deck, QUIZ, LAST_STEP);
        var again = await MoveAsync(second, deck, QUIZ, LAST_STEP);
        Clock.Advance(Presentations.SAME_ENTRY);
        var later = await MoveAsync(second, deck, QUIZ, LAST_STEP);

        again.ShouldBe((QUIZ, 4));
        later.ShouldBe((QUIZ, LAST_STEP));
    }

    [Test]
    public async Task Update_WhenTheReadFails_ShouldUseTheSentStep()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 4);
        await MoveAsync(presenter, deck, AFTER, 0);
        _reads.Fail = true;

        var back = await MoveAsync(presenter, deck, QUIZ, 1);

        back.ShouldBe((QUIZ, 1));
        _reads.Of(deck).ShouldBe(2);
    }

    [Test]
    public async Task Update_WhenTheDeckHasNoQuiz_ShouldReadNothingMore()
    {
        var (deck, presenter) = await LiveQuizAsync(quiz: false);

        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, AFTER, 0);

        _reads.Of(deck).ShouldBe(0);
        // The counter does count: the same move onto a quiz reads once.
        await MakeQuizAsync(deck);
        await MoveAsync(presenter, deck, QUIZ, 0);
        _reads.Of(deck).ShouldBe(1);
    }

    [Test]
    public async Task Update_WhenTheDeckIsNotLive_ShouldUseTheSentStep()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 4);
        await MoveAsync(presenter, deck, AFTER, 0);
        (await Client.DeleteAsync($"/api/decks/{deck}/live")).EnsureSuccessStatusCode();

        var back = await MoveAsync(presenter, deck, QUIZ, LAST_STEP);

        back.ShouldBe((QUIZ, LAST_STEP));
        _reads.Of(deck).ShouldBe(2);
    }

    [Test]
    public async Task Update_WhenTheQuizWasEditedToFewerSteps_ShouldStayWithinThem()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, QUIZ, 6);
        await MoveAsync(presenter, deck, AFTER, 0);
        await DbAsync(db => db.Slides.Where(s => s.DeckId == deck && s.Position == QUIZ - 1)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.Steps, 3)));

        var back = await MoveAsync(presenter, deck, QUIZ, 3);

        back.ShouldBe((QUIZ, 3));
    }

    // A double press, or a held ← from the slide after: the second move is worked out from the same state as the first.
    [Test]
    public async Task Update_WhenTheMoveThatEnteredTheQuizComesAgain_ShouldStayWhereItWasLeft()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, QUIZ, 4);
        await MoveAsync(presenter, deck, AFTER, 0);
        await MoveAsync(presenter, deck, QUIZ, LAST_STEP);

        var again = await MoveAsync(presenter, deck, QUIZ, LAST_STEP);
        var blacked = (await presenter.UpdateAsync(deck, QUIZ, LAST_STEP, black: true)).GetProperty("step").GetInt32();
        Clock.Advance(Presentations.SAME_ENTRY);
        var later = await MoveAsync(presenter, deck, QUIZ, LAST_STEP);

        again.ShouldBe((QUIZ, 4));
        blacked.ShouldBe(4);
        later.ShouldBe((QUIZ, LAST_STEP));
    }

    [Test]
    public async Task Update_WhenTheStepMovedOnSinceTheEntry_ShouldTakeTheSentStep()
    {
        var (deck, presenter) = await LiveQuizAsync();
        await MoveAsync(presenter, deck, QUIZ, 4);
        await MoveAsync(presenter, deck, AFTER, 0);
        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, QUIZ, 5);

        var toStart = await MoveAsync(presenter, deck, QUIZ, 0);

        toStart.ShouldBe((QUIZ, 0));
    }

    [Test]
    public async Task Update_WhenASecondDeviceSendsTheSameMove_ShouldStayWhereTheQuizWasLeft()
    {
        var (deck, presenter) = await LiveQuizAsync();
        var second = await ConnectAsync(deck, "k-2");
        await MoveAsync(presenter, deck, QUIZ, 0);
        await MoveAsync(presenter, deck, QUIZ, 4);
        await MoveAsync(presenter, deck, AFTER, 0);

        await Task.WhenAll(MoveAsync(presenter, deck, QUIZ, 0), MoveAsync(second, deck, QUIZ, 0));

        (await PositionAsync(deck)).ShouldBe((QUIZ, 4));
        (await RunStepAsync(deck)).ShouldBe(4);
    }

    // One device's move is still reading where the quiz was left when the other's has entered and gone on.
    [Test]
    public async Task Update_WhenAnotherDeviceEnteredWhileTheStepWasRead_ShouldLeaveTheRoomWhereItIs()
    {
        var (deck, presenter) = await LiveQuizAsync();
        var second = await ConnectAsync(deck, "k-2");
        await MoveAsync(presenter, deck, QUIZ, 4);
        await MoveAsync(presenter, deck, AFTER, 0);
        var held = _reads.HoldNext();

        var slow = MoveAsync(presenter, deck, QUIZ, LAST_STEP);
        await held.EnteredAsync();
        await MoveAsync(second, deck, QUIZ, 0);
        await MoveAsync(second, deck, QUIZ, 5);
        held.Release();

        (await slow).ShouldBe((QUIZ, 5));
        (await RunStepAsync(deck)).ShouldBe(5);
    }

    private async Task<(string Deck, PresentationStates Presenter)> LiveQuizAsync(bool quiz = true)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deck, "Small batches ship sooner");
        await DeckSeed.AddQuoteAsync(agent, deck, "Review is a gift");
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it");
        if (quiz)
        {
            await MakeQuizAsync(deck);
        }
        (await Client.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();
        return (deck, await ConnectAsync(deck, "k-1"));
    }

    private Task MakeQuizAsync(string deck, int slide = QUIZ) => MakeQuizAsync(Factory.Services, deck, slide);

    private static async Task MakeQuizAsync(IServiceProvider services, string deck, int slide)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slideId = await db.Slides.Where(s => s.DeckId == deck && s.Position == slide - 1).Select(s => s.Id).SingleAsync();
        await new QuizRowSeed(services).QuizAsync(slideId);
        await db.Slides.Where(s => s.Id == slideId).ExecuteUpdateAsync(set => set.SetProperty(s => s.Steps, LAST_STEP));
    }

    private async Task<PresentationStates> ConnectAsync(string deck, string clientId)
    {
        var connection = await PresentationStates.ConnectAsync(Factory, SignedInAs);
        _connections.Add(connection);
        await connection.JoinAsync(deck, clientId);
        return connection;
    }

    private static async Task<(int Slide, int Step)> MoveAsync(PresentationStates from, string deck, int slide, int step)
    {
        var state = await from.UpdateAsync(deck, slide, step);
        return (state.GetProperty("slide").GetInt32(), state.GetProperty("step").GetInt32());
    }

    private async Task<(int Slide, int Step)> PositionAsync(string deck)
    {
        var state = (await Factory.Services.GetRequiredService<IPresentations>().GetAsync(deck))!;
        return (state.Slide, state.Step);
    }

    private Task<int> RunStepAsync(string deck)
        => DbAsync(db => db.QuizRuns
            .Where(r => db.AudienceSessions.Any(s => s.Id == r.SessionId && s.DeckId == deck))
            .Select(r => r.Step)
            .SingleAsync());

    private async Task<T> DbAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private sealed class Reads
    {
        private readonly ConcurrentQueue<string> _decks = new();
        private Gate? _hold;

        public bool Fail { get; set; }

        public int Of(string deck) => _decks.Count(d => d == deck);

        public Gate HoldNext()
        {
            var gate = new Gate();
            gate.Arm("read");
            _hold = gate;
            return gate;
        }

        public async Task<int?> ReadAsync(IQuizResume inner, string deck, int slide)
        {
            _decks.Enqueue(deck);
            if (Fail)
            {
                throw new InvalidOperationException("The read failed.");
            }
            var step = await inner.StepAsync(deck, slide);
            if (Interlocked.Exchange(ref _hold, null) is { } gate)
            {
                await gate.PassAsync("read");
            }
            return step;
        }
    }

    private sealed class WatchedResume(IQuizResume inner, Reads reads) : IQuizResume
    {
        public Task<int?> StepAsync(string deckId, int slide) => reads.ReadAsync(inner, deckId, slide);
    }
}
