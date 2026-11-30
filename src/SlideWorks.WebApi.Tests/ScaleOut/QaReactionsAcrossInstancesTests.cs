using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Q&A, reactions and open responses as two pods serve them (C9): hosts A and B on one database and one Redis prefix
// (TwoInstances, always Postgres and Redis). Sam owns a deck with a quote, a Q&A and a word-cloud slide and goes live on A; each
// pod's registry is a SettablePresentations on slide 1. The clock is fake. Every race is made with a gate at the point where
// the two pods would otherwise interleave, so none of it depends on timing.
[TestFixture]
[CancelAfter(120000)]
public class QaReactionsAcrossInstancesTests
{
    private const int WORD_CLOUD_SLIDE = 3;

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    // B's publish queues behind A's, which is stopped at A's hub send while it holds the deck's qa-publish lock. The owner, watching on
    // A, hears A's whole publish before B's, so no later view carries a lower seq; and the phone on B never sees an older list
    // after a newer one (without the lock held to the send, B's newer tally went out first and A's stale one after it).
    [Test]
    public async Task QuestionTally_WhenPublishedFromBothInstances_ShouldEndOnTheLatestList()
    {
        await using var world = await World.StartAsync(_clock);
        var live = await world.GoLiveAsync();
        await using var owner = await HubReceiver.StartAsync(world.Pods.A.Factory, TestUser.Sam);
        await owner.Connection.InvokeAsync("WatchAudience", live.Deck);
        await using var phone = await GuestClient.ConnectAsync(world.Pods.B.Factory);
        await phone.Connection.InvokeAsync<JsonElement>("JoinAudience", live.Code);
        await using var asker = await GuestClient.ConnectAsync(world.Pods.B.Factory);
        await asker.Connection.InvokeAsync<JsonElement>("JoinAudience", live.Code);
        (await asker.AskAsync(live.Code, new AskRequest("How small is small?", null))).StatusCode.ShouldBe(HttpStatusCode.Created);
        // The first question's publish, from B's pump, has reached the phone before A's publish starts.
        var round = await world.RoundAsync(live.Session);
        var first = await world.Pods.A.Services.GetRequiredService<QaRevisions>().CurrentAsync(round.ToString());
        await ReadTalliesUntilAsync(phone, first);
        // Anything else the first question's publishes sent is read off before A starts, so the next tallies are A's and B's alone.
        await world.PhoneMarkersAsync(live.Deck);
        await ReadTalliesUntilMarkersAsync(phone, 2);
        var relayA = world.Pods.A.Services.GetRequiredService<GatedAudienceEvents>();
        var queued = world.Pods.B.Services.GetRequiredService<LockWatch>().ArmAsync("qa-publish:");

        // A publishes and its relay stops at the first event, still holding the lock: A's hub send has not happened.
        var sending = relayA.ArmAsync();
        var fromA = world.Pods.A.Services.GetRequiredService<IQuestionPublisher>().PublishAsync(live.Deck);
        await Within(sending);
        // B's ask is not awaited: its pump's publish queues behind A's lock, which is held until A's send completes.
        var ask = asker.AskAsync(live.Code, new AskRequest("And who decides?", null));
        await Within(queued);
        ask.IsCompleted.ShouldBeFalse("B cannot publish while A's send is pending");
        fromA.IsCompleted.ShouldBeFalse("A's publish still holds the qa-publish lock until its hub send completes");
        relayA.Release();
        await Within(fromA);
        (await Within(ask)).StatusCode.ShouldBe(HttpStatusCode.Created);

        var markers = await world.MarkersAsync(live.Deck);
        var seen = await ReadUntilMarkersAsync(owner, markers);
        var seqs = seen.Where(e => e.Type == "questionControl").Select(e => e.Seq).ToList();
        seqs.ShouldBe([.. seqs.Order()], "the owner hears the views in seq order: ");
        seqs.Distinct().Count().ShouldBe(seqs.Count);
        var latest = await world.Pods.A.Services.GetRequiredService<QaRevisions>().CurrentAsync(round.ToString());
        latest.ShouldBeGreaterThan(first);
        // The phone hears exactly A's tally and then B's, up to the markers each pod sent after its own publishes: no queued
        // third revision, and never an older list after a newer one. B's ask is stored before A's tally is built (the ask is not
        // held by the lock, only its publish is), so both carry the new list.
        await world.PhoneMarkersAsync(live.Deck);
        var tallies = await ReadTalliesUntilMarkersAsync(phone, markers);
        tallies.ShouldBe([latest, latest], "A's tally goes out, then B's");
    }

    // Taps land in Redis from both pods. A's flush stops after its drain (it holds the session's lock), B taps and then reads the
    // totals: B waits for the lock, so the read is the stored taps plus the pending ones, with none missed (they are in A's
    // hands) and none counted twice. After the flush every tap is stored once, whichever pod took it.
    [Test]
    public async Task ReactionTotals_WhenTappedOnBothInstances_ShouldWriteEachTapOnce()
    {
        await using var world = await World.StartAsync(_clock);
        var live = await world.GoLiveAsync();
        await using var onA = await World.JoinAsync(world.Pods.A, live);
        await using var onB = await World.JoinAsync(world.Pods.B, live);
        await TapAsync(onA, live, "clap", "clap", "heart");
        await TapAsync(onB, live, "clap", "wow");
        var gate = world.Gate;
        gate.Arm($"drain-after:reactions:{live.Session}:counts");
        var queued = world.Pods.B.Services.GetRequiredService<LockWatch>().ArmAsync("reactions:");

        var flushing = Task.Run(() => world.Pods.A.Services.GetRequiredService<IReactions>().EndSessionAsync(live.Session));
        await gate.EnteredAsync();
        await TapAsync(onB, live, "wow", "wow");
        var totals = Task.Run(() => world.Pods.B.Services.GetRequiredService<IReactions>().TotalsAsync(live.Session));
        await Within(queued);
        totals.IsCompleted.ShouldBeFalse("B's read waits for the flush that holds the taps");
        gate.Release();
        await Within(flushing);

        (await Within(totals)).ShouldBe(new ReactionCounts(0, 1, 0, 3, 3), "every tap, once");
        (await world.StoredAsync(live.Session)).ShouldBe([(ReactionEmoji.Clap, 3), (ReactionEmoji.Heart, 1), (ReactionEmoji.Wow, 1)], ignoreOrder: true);
        // The two wow taps that came in after the drain are still pending, and the next flush writes them once.
        await world.Pods.B.Services.GetRequiredService<IReactions>().EndSessionAsync(live.Session);
        (await world.StoredAsync(live.Session)).ShouldBe([(ReactionEmoji.Clap, 3), (ReactionEmoji.Heart, 1), (ReactionEmoji.Wow, 3)], ignoreOrder: true);
        (await world.Pods.A.Services.GetRequiredService<IReactions>().TotalsAsync(live.Session)).ShouldBe(new ReactionCounts(0, 1, 0, 3, 3));
    }

    // The session ends on A while B holds undrained taps: A's drain takes B's taps too, and B's own timer has nothing left to
    // write when it fires. Both guests are recorded once.
    [Test]
    public async Task ReactionTotals_WhenSessionEndsOnInstanceA_ShouldIncludeInstanceBsTaps()
    {
        await using var world = await World.StartAsync(_clock);
        var live = await world.GoLiveAsync();
        await using var onA = await World.JoinAsync(world.Pods.A, live);
        await using var onB = await World.JoinAsync(world.Pods.B, live);
        await TapAsync(onA, live, "laugh");
        await TapAsync(onB, live, "laugh", "laugh", "thumbsUp");

        await world.Pods.A.Services.GetRequiredService<IReactions>().EndSessionAsync(live.Session);
        _clock.Advance(ReactionFlusher.Interval);
        var totals = await world.Pods.B.Services.GetRequiredService<IReactions>().TotalsAsync(live.Session);

        totals.ShouldBe(new ReactionCounts(1, 0, 3, 0, 0));
        (await world.StoredAsync(live.Session)).ShouldBe([(ReactionEmoji.Laugh, 3), (ReactionEmoji.ThumbsUp, 1)], ignoreOrder: true);
        (await world.GuestsAsync(live.Session)).Count.ShouldBe(2);
    }

    // Both pods are told the presenter arrived on the word-cloud slide at the same moment. A takes the deck's open-arrival lock
    // and is stopped inside it; B queues behind it, and when A is let go B finds A's round and opens none.
    [Test]
    public async Task OpenRound_WhenBothInstancesArriveOnTheSlideAtOnce_ShouldOpenOneRound()
    {
        await using var world = await World.StartAsync(_clock, gateLocks: true);
        var live = await world.GoLiveAsync();
        var arrival = (await world.Pods.A.Services.GetRequiredService<IPresentations>().GetAsync(live.Deck))! with { Slide = WORD_CLOUD_SLIDE };
        var gate = world.Gate;
        gate.Arm($"lock-after:open-arrival:{live.Deck}");
        var queued = world.Pods.B.Services.GetRequiredService<LockWatch>().ArmAsync("open-arrival:");

        var fromA = ArriveAsync(world.Pods.A, arrival);
        await gate.EnteredAsync();
        var fromB = ArriveAsync(world.Pods.B, arrival);
        await Within(queued);
        fromB.IsCompleted.ShouldBeFalse("B cannot arrive while A holds the lock");
        gate.Release();
        await Within(Task.WhenAll(fromA, fromB));

        await using var scope = world.Pods.A.Services.CreateAsyncScope();
        var rounds = await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenRounds.AsNoTracking().Where(r => r.SessionId == live.Session).ToListAsync();
        rounds.Count.ShouldBe(1);
        rounds.Single().Number.ShouldBe(1);
    }

    // A change from an earlier presentation reaches a pod after the presenter stopped and started again (a new epoch): it is
    // ignored, and no round opens for a slide the new presentation is not on.
    [Test]
    public async Task OpenRound_WhenAnOldEpochsArrivalResumesAfterANewEpochStarted_ShouldBeIgnored()
    {
        await using var world = await World.StartAsync(_clock);
        var live = await world.GoLiveAsync();
        var old = SettablePresentations.At(live.Deck, WORD_CLOUD_SLIDE);
        world.Pods.A.Services.GetRequiredService<SettablePresentations>().Set(old with { Epoch = "p-new", Slide = 1 });

        await Within(ArriveAsync(world.Pods.A, old));

        await using var scope = world.Pods.A.Services.CreateAsyncScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenRounds.AsNoTracking().CountAsync(r => r.SessionId == live.Session)).ShouldBe(0);
    }

    private static Task ArriveAsync(TwoInstances.Instance pod, PresentationState state)
        => Task.Run(() => pod.Services.GetServices<IPresentationObserver>().OfType<OpenResponseArrival>().Single().OnChangedAsync(state));

    private static async Task TapAsync(GuestClient guest, Live live, params string[] emoji)
    {
        foreach (var e in emoji)
        {
            (await guest.ReactAsync(live.Code, new ReactionRequest(e))).StatusCode.ShouldBe(HttpStatusCode.NoContent, e);
        }
    }

    private static async Task Within(Task task) => await Bounded.AwaitAsync(task, "The step", Gate.DefaultLimit);

    private static async Task<T> Within<T>(Task<T> task)
    {
        await Within((Task)task);
        return await task;
    }

    private sealed record Seen(string Type, long Seq);

    // Every marker is a reactions event; a pod's sends reach the owner in order, so once both have arrived all either pod sent
    // before has too.
    private static async Task<List<Seen>> ReadUntilMarkersAsync(HubReceiver owner, int markers)
    {
        var seen = new List<Seen>();
        var found = new HashSet<int>();
        while (found.Count < markers)
        {
            var frame = await HubReceiver.NextQaEventAsync(owner.NextAudienceAsync);
            var type = frame.GetProperty("type").GetString()!;
            if (type == "reactions")
            {
                found.Add(frame.GetProperty("slide").GetInt32());
                continue;
            }
            seen.Add(new Seen(type, type == "questionControl" ? frame.GetProperty("control").GetProperty("seq").GetInt64() : 0));
        }
        return seen;
    }

    private static async Task<List<long>> ReadTalliesUntilAsync(GuestClient phone, long revision)
    {
        var revisions = new List<long>();
        while (revisions.LastOrDefault() != revision)
        {
            var frame = await HubReceiver.NextQaEventAsync(phone.NextAudienceAsync);
            if (frame.GetProperty("type").GetString() == "questionTally")
            {
                revisions.Add(frame.GetProperty("listRevision").GetInt64());
            }
        }
        return revisions;
    }

    private static async Task<List<long>> ReadTalliesUntilMarkersAsync(GuestClient phone, int markers)
    {
        var revisions = new List<long>();
        var found = 0;
        while (found < markers)
        {
            var frame = await HubReceiver.NextQaEventAsync(phone.NextAudienceAsync);
            if (frame.GetProperty("type").GetString() != "questionTally")
            {
                continue;
            }
            var revision = frame.GetProperty("listRevision").GetInt64();
            if (revision < 0)
            {
                found++;
            }
            else
            {
                revisions.Add(revision);
            }
        }
        return revisions;
    }

    private sealed record Live(string Deck, Guid Session, string Code);

    private sealed class World : IAsyncDisposable
    {
        private World(TwoInstances pods, Gate gate)
        {
            Pods = pods;
            Gate = gate;
        }

        public TwoInstances Pods { get; }

        public Gate Gate { get; }

        public static async Task<World> StartAsync(FakeTimeProvider clock, bool gateLocks = false)
        {
            var gate = new Gate();
            var pods = await TwoInstances.StartAsync(clock, configureServices: services =>
            {
                services.AddSingleton<SettablePresentations>().AddSingleton<IPresentations>(provider => provider.GetRequiredService<SettablePresentations>());
                GatedAudienceEvents.Decorate(services);
                services.Decorate<ILiveSeq>((_, inner) => new GatedLiveSeq(inner, gate));
                services.AddSingleton<LockWatch>().Decorate<ILiveLocks>((sp, inner) => new WatchedLiveLocks(inner, sp.GetRequiredService<LockWatch>()));
                services.Decorate<ILiveStore>((_, inner) => new GatedDrainStore(inner, gate));
                if (gateLocks)
                {
                    services.Decorate<ILiveLocks>((_, inner) => new GatedAfterLocks(inner, gate));
                }
            });
            return new World(pods, gate);
        }

        public async Task<Live> GoLiveAsync()
        {
            string deck;
            await using (var agent = await McpTestClient.ConnectAsAsync(Pods.A.Factory, TestUser.Sam))
            {
                deck = await DeckSeed.CreateDeckAsync(agent);
                await DeckSeed.AddQuoteAsync(agent, deck, "Small batches ship sooner");
                await DeckSeed.AddSlideAsync(agent, deck, "qa", JsonSerializer.Serialize(new { title = "Questions from the room" }));
                await DeckSeed.AddSlideAsync(agent, deck, "word-cloud", """{"question":"How do you feel?"}""");
            }
            using var sam = Pods.A.ClientFor(TestUser.Sam);
            var response = await sam.PostAsync($"/api/decks/{deck}/live", null);
            response.EnsureSuccessStatusCode();
            var body = await response.Content.ReadFromJsonAsync<JsonElement>();
            foreach (var pod in new[] { Pods.A, Pods.B })
            {
                pod.Services.GetRequiredService<SettablePresentations>().Set(SettablePresentations.At(deck, 1));
            }
            return new Live(deck, Guid.Parse(body.GetProperty("sessionId").GetString()!), body.GetProperty("code").GetString()!);
        }

        public static async Task<GuestClient> JoinAsync(TwoInstances.Instance pod, Live live)
        {
            var guest = await GuestClient.ConnectAsync(pod.Factory);
            await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", live.Code);
            return guest;
        }

        // One reactions event from each pod, as a marker the owner can wait for.
        public async Task<int> MarkersAsync(string deck)
        {
            await Task.WhenAll(new[] { Pods.A, Pods.B }.Select((pod, index) => pod.Services.GetRequiredService<IAudienceEvents>()
                .PublishAsync(new ReactionsBurst(deck, index + 1, new ReactionCounts(1, 0, 0, 0, 0)))));
            return 2;
        }

        // One questionTally with a negative revision from each pod, as a marker the phone can wait for (a reactions event
        // does not reach a phone).
        public Task PhoneMarkersAsync(string deck)
            => Task.WhenAll(new[] { Pods.A, Pods.B }.Select((pod, index) => pod.Services.GetRequiredService<IAudienceEvents>()
                .PublishDeliveredAsync(new QuestionTally(deck, "marker", -(index + 1), []))));

        public async Task<Guid> RoundAsync(Guid session)
        {
            await using var scope = Pods.A.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            return await db.PollRounds.AsNoTracking().Where(r => r.SessionId == session && r.Kind == SlideWorks.Core.Polls.PollKind.Qa && r.ClosedAt == null).Select(r => r.Id).SingleAsync();
        }

        public async Task<IReadOnlyList<(ReactionEmoji Emoji, int Count)>> StoredAsync(Guid session)
        {
            await using var scope = Pods.A.Services.CreateAsyncScope();
            var rows = await scope.ServiceProvider.GetRequiredService<AppDbContext>().ReactionTotals.AsNoTracking().Where(t => t.SessionId == session).ToListAsync();
            return [.. rows.GroupBy(t => t.Emoji).Select(g => (g.Key, g.Sum(t => t.Count)))];
        }

        public async Task<IReadOnlyList<string>> GuestsAsync(Guid session)
        {
            await using var scope = Pods.A.Services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<AppDbContext>().ReactionGuests.AsNoTracking().Where(g => g.SessionId == session).Select(g => g.GuestId).ToListAsync();
        }

        public ValueTask DisposeAsync()
        {
            Gate.Release();
            foreach (var pod in new[] { Pods.A, Pods.B })
            {
                pod.Services.GetRequiredService<GatedAudienceEvents>().Release();
            }
            return Pods.DisposeAsync();
        }
    }
}
