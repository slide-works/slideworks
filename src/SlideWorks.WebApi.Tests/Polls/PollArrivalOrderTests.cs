using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Polls;

// The arrival rule against SW-4's ordering (V4): the registry notifies its observers outside its per-deck lock, so states
// can reach them out of order and concurrently. Arrival acts on the presenter's position as the registry holds it when its
// turn comes, so whatever order the notifications land in, the only round left open is the one on the presenter's actual
// slide. These run the real IPolls, so the end state is read back through the presenter's poll route. The registry is
// SettablePresentations: a test sets the position and then delivers whatever states it likes to every observer, as the
// registry does after it releases its lock. Each test makes its own deck.
[TestFixture]
[CancelAfter(120000)]
public class PollArrivalOrderTests : PollTestFixture
{
    private const int CHANGES = 24;

    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(30);

    // The presenter went 2 then 3, both on-arrival polls, and the registry is on 3; the two notifications land 3 then 2.
    [Test]
    public async Task Presenter_WhenStatesForAdjacentPollsArriveInReverse_ShouldLeaveThePresentersSlideOpen()
    {
        var poll = await SeedPollAsync();
        var next = await AddPollAsync(poll.DeckId);
        Presentations.Set(SettablePresentations.At(poll.DeckId, next, seq: 2));

        await NotifyAsync(SettablePresentations.At(poll.DeckId, next, seq: 2));
        await NotifyAsync(SettablePresentations.At(poll.DeckId, poll.Slide, seq: 1));

        (await PhaseAsync(poll.DeckId, next)).ShouldBe("open");
        (await PhaseAsync(poll.DeckId, poll.Slide)).ShouldBe("draft");
    }

    // Many moves across the deck, each set on the registry and then notified at once, so the notifications run concurrently
    // and in any order. The last move is to a poll no earlier move reached: it must end open, and nothing else open.
    [Test]
    [Repeat(10)]
    public async Task Presenter_WhenManyStatesForOneDeckArriveConcurrently_ShouldLeaveOnlyTheCurrentSlidesPollOpen()
    {
        var poll = await SeedPollAsync();
        var third = await AddPollAsync(poll.DeckId);
        var last = await AddPollAsync(poll.DeckId);
        int[] visited = [poll.OtherSlide, poll.Slide, third];

        var notifications = new List<Task>();
        for (var i = 0; i < CHANGES; i++)
        {
            var state = SettablePresentations.At(poll.DeckId, visited[i % visited.Length], seq: i + 1);
            Presentations.Set(state);
            notifications.Add(Task.Run(() => NotifyAsync(state)));
        }
        var final = SettablePresentations.At(poll.DeckId, last, seq: CHANGES + 1);
        Presentations.Set(final);
        notifications.Add(Task.Run(() => NotifyAsync(final)));
        var all = Task.WhenAll(notifications);
        var first = await Task.WhenAny(all, Task.Delay(_bound));

        first.ShouldBe(all, "the notifications did not all finish within the bound");
        await all;

        (await PhaseAsync(poll.DeckId, last)).ShouldBe("open");
        (await PhaseAsync(poll.DeckId, poll.Slide)).ShouldNotBe("open");
        (await PhaseAsync(poll.DeckId, third)).ShouldNotBe("open");
    }

    // The arrival generation fence (SW-1190): an arrival whose lease lapsed finishes after newer arrivals recorded the presenter's later
    // moves (away, then back onto the poll, which reopens it), and the presenter pressed Close by hand. The stale arrival read the move back onto the poll as a reopen, so without the
    // fence it would reopen the poll the presenter just closed. It must do nothing. The stale arrival is held at its isCurrent
    // read (the second read of the arrival key), after it wrote its generation and before it acts. The poll already has a closed
    // round, so both arrivals read the move back onto it as a reopen.
    [Test]
    public async Task Arrival_WhenAStaleArrivalFinishesAfterANewerOneAndAManualClose_ShouldLeaveThePollClosed()
    {
        var poll = await SeedPollAsync();
        var earlier = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.CloseAsync(earlier.Id, joinedAtClose: 0);
        await MoveAsync(poll.DeckId, poll.OtherSlide);
        var gate = new Gate();
        var stale = new PollArrivalObserver(
            Factory.Services.GetRequiredService<IServiceScopeFactory>(),
            new LapsedLocks(),
            new StalledSecondReadStore(Factory.Services.GetRequiredService<ILiveStore>(), LiveKeys.PollArrival(poll.DeckId), gate),
            NullLogger<PollArrivalObserver>.Instance);
        var arrived = SettablePresentations.At(poll.DeckId, poll.Slide, seq: 2);
        Presentations.Set(arrived);

        var staleArrival = stale.OnChangedAsync(arrived);
        try
        {
            await gate.EnteredAsync();
            var away = SettablePresentations.At(poll.DeckId, poll.OtherSlide, seq: 3);
            Presentations.Set(away);
            await NotifyAsync(away);
            var back = SettablePresentations.At(poll.DeckId, poll.Slide, seq: 4);
            Presentations.Set(back);
            await NotifyAsync(back);
            (await PhaseAsync(poll.DeckId, poll.Slide)).ShouldBe("open");
            var closed = await Client.PostAsync($"/api/decks/{poll.DeckId}/polls/{poll.Slide}/close", null);
            closed.EnsureSuccessStatusCode();
            (await PhaseAsync(poll.DeckId, poll.Slide)).ShouldBe("closed");
        }
        finally
        {
            gate.Release();
        }
        await staleArrival.BoundedAsync();

        (await PhaseAsync(poll.DeckId, poll.Slide)).ShouldBe("closed");
    }

    private sealed class LapsedLocks : ILiveLocks
    {
        public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default) => Task.FromResult<IAsyncDisposable>(new Lapsed());

        private sealed class Lapsed : IAsyncDisposable
        {
            public ValueTask DisposeAsync() => ValueTask.CompletedTask;
        }
    }

    // Holds the second read of one key once its value has been read: the first read is the arrival's own, the second is isCurrent.
    private sealed class StalledSecondReadStore(ILiveStore inner, string watched, Gate gate) : DelegatingLiveStore(inner)
    {
        private int _reads;

        public override async Task<LiveValue<T>?> GetAsync<T>(string key)
        {
            var value = await base.GetAsync<T>(key);
            if (key == watched && Interlocked.Increment(ref _reads) == 2)
            {
                gate.Arm($"get-after:{watched}");
                await gate.PassAsync($"get-after:{watched}");
            }
            return value;
        }
    }

    // What the registry does after it releases its lock: tell every observer, in turn, about one state.
    private async Task NotifyAsync(PresentationState state)
    {
        foreach (var observer in Factory.Services.GetServices<IPresentationObserver>())
        {
            await observer.OnChangedAsync(state);
        }
    }

    // Appends an on-arrival poll slide to the deck. Returns its number.
    private async Task<int> AddPollAsync(string deckId)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var added = await DeckSeed.AddSlideAsync(agent, deckId, "poll", JsonSerializer.Serialize(new { question = "Which day do we ship?", options = new[] { "Tuesday", "Friday" } }));
        return added.GetProperty("slide").GetInt32();
    }

    private async Task<string> PhaseAsync(string deckId, int slide)
    {
        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deckId}/polls/{slide}");
        return view.GetProperty("phase").GetString()!;
    }
}
