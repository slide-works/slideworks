using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// The captions room, gate and history as two pods use them: instance A and B on one Redis prefix and one database (TwoInstances
// runs on Postgres and Redis whatever tier the run is on). The speaker's phone, the presenter and the guests are each on one
// pod. The presentations registry is still per pod, so every connection that joins a presentation does so on the pod it
// calls captions on; the captions state is what crosses.
[TestFixture]
[CancelAfter(120000)]
public class CaptionsAcrossInstancesTests
{
    private static readonly LivePodsTiming SHORT_BEATS = new(TimeSpan.FromSeconds(1), TimeSpan.FromMilliseconds(300));

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));
    private readonly List<IAsyncDisposable> _connections = [];
    private readonly TrackedHistory _added = new();

    [TearDown]
    public async Task DisconnectAsync()
    {
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [Test]
    public async Task SendCaption_WhenSpeakerOnInstanceBAndViewerOnInstanceA_ShouldReachTheViewer()
    {
        await using var pods = await StartAsync();
        var (deck, code) = await LiveDeckAsync(pods);
        var viewer = await GuestAsync(pods.A, code);
        var speaker = await PhoneAsync(pods.B, deck, "k-b");

        await speaker.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        (await NextOfTypeAsync(viewer, "captionsState")).GetProperty("state").GetString().ShouldBe("live");
        await speaker.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "From the other pod"));

        (await NextOfTypeAsync(viewer, "caption")).GetProperty("text").GetString().ShouldBe("From the other pod");
    }

    [Test]
    public async Task CatchUp_WhenGuestJoinsOnInstanceA_ShouldGetLinesSpokenOnInstanceB()
    {
        await using var pods = await StartAsync();
        var (deck, code) = await LiveDeckAsync(pods);
        var speaker = await PhoneAsync(pods.B, deck, "k-b");
        await speaker.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        await speaker.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "First"));
        await speaker.Connection.InvokeAsync("SendCaption", deck, Segment(2, "final", "Second"));

        var late = await GuestAsync(pods.A, code);

        (await NextOfTypeAsync(late, "captionsState")).GetProperty("state").GetString().ShouldBe("live");
        (await NextOfTypeAsync(late, "caption")).GetProperty("text").GetString().ShouldBe("First");
        (await NextOfTypeAsync(late, "caption")).GetProperty("text").GetString().ShouldBe("Second");
    }

    // Adversarial: the final is stored and the publish has not yet happened when a guest joins on the other pod. The final's store and
    // publish run under the deck's captions gate and the join reads its catch-up under the same gate, so the join waits and then
    // sees the line once (in the history it reads) or live, never both and never neither.
    [Test]
    public async Task CatchUp_WhenGuestJoinsBetweenTheStoreAndThePublishOfAFinal_ShouldGetTheLineExactlyOnce()
    {
        await using var pods = await StartAsync();
        var (deck, code) = await LiveDeckAsync(pods);
        var speaker = await PhoneAsync(pods.B, deck, "k-b");
        await speaker.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _added.HoldAfterStore();
        await speaker.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "In the gap"));
        await _added.Stored.BoundedAsync();

        var guest = await GuestClient.ConnectAsync(pods.A.Factory);
        _connections.Add(guest);
        var queued = pods.A.Services.GetRequiredService<SignallingCaptionsDeckGate>().NextLockRequestedAsync(deck);
        var joining = guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        await queued.BoundedAsync();
        _added.Release();
        await joining.BoundedAsync();
        await speaker.Connection.InvokeAsync("SendCaption", deck, Segment(2, "final", "After"));

        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("live");
        (await NextOfTypeAsync(guest, "caption")).GetProperty("text").GetString().ShouldBe("In the gap");
        (await NextOfTypeAsync(guest, "caption")).GetProperty("text").GetString().ShouldBe("After");
    }

    [Test]
    public async Task SpeakerLeft_WhenSpeakerReconnectsOnTheOtherInstance_ShouldResumeTheRun()
    {
        await using var pods = await StartAsync();
        var (deck, code) = await LiveDeckAsync(pods);
        var guest = await GuestAsync(pods.B, code);
        var speaker = await PhoneAsync(pods.A, deck, "k-a");
        await speaker.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        var run = (await RoomOf(pods.B).CurrentAsync(deck)).RunId;

        await speaker.Connection.StopAsync();
        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("reconnecting");
        var back = await PhoneAsync(pods.B, deck, "k-a");
        await back.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("live");
        var resumed = await RoomOf(pods.A).CurrentAsync(deck);
        resumed.RunId.ShouldBe(run);
        resumed.ReconnectDeadlineMs.ShouldBeNull();
    }

    // Adversarial: the first drop (seen on A) leaves a timer on A. The speaker resumes on B and drops again five minutes later, so the
    // room's deadline is later than A's timer. A's timer fires at its time and finds a Reconnecting room of the same run whose stored
    // deadline has not passed: it must not end the newer drop early.
    [Test]
    public async Task TurnOffAsync_WhenAStaleTimerFiresDuringANewerDrop_ShouldKeepTheRoom()
    {
        await using var pods = await StartAsync();
        var (deck, code) = await LiveDeckAsync(pods);
        var guest = await GuestAsync(pods.B, code);
        var speaker = await PhoneAsync(pods.A, deck, "k-a");
        await speaker.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        var run = (await RoomOf(pods.B).CurrentAsync(deck)).RunId;
        await speaker.Connection.StopAsync();
        _ = await NextOfTypeAsync(guest, "captionsState");
        var back = await PhoneAsync(pods.B, deck, "k-a");
        await back.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        _clock.Advance(TimeSpan.FromMinutes(5));
        await back.Connection.StopAsync();
        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("reconnecting");
        _clock.Advance(CaptionsReconnectSweep.GRACE - TimeSpan.FromMinutes(5));

        await pods.A.Services.GetRequiredService<CaptionsReconnectSweep>().TurnOffAsync(deck, run);

        (await RoomOf(pods.B).CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Reconnecting);
    }

    [Test]
    public async Task Room_WhenSpeakersPodStopsBeating_ShouldGoToReconnecting()
    {
        await using var pods = await StartAsync();
        var (deck, code) = await LiveDeckAsync(pods);
        var guest = await GuestAsync(pods.B, code);
        var speaker = await PhoneAsync(pods.A, deck, "k-a");
        await speaker.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        var onB = pods.B.Services.GetRequiredService<ILivePods>();
        var speakersPod = pods.A.Services.GetRequiredService<ILivePods>();
        (await RoomOf(pods.B).CurrentAsync(deck)).SpeakerPodId.ShouldBe(speakersPod.Id);
        await pods.B.Services.GetRequiredService<CaptionsReconnectSweep>().SweepAsync();
        (await RoomOf(pods.B).CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Live);

        await ((IHostedService)speakersPod).StopAsync(CancellationToken.None);
        await Eventually.HoldsAsync(async () => !(await onB.AliveAsync([speakersPod.Id])).Contains(speakersPod.Id), "the stopped pod drops out of the alive set");
        await pods.B.Services.GetRequiredService<CaptionsReconnectSweep>().SweepAsync();

        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("reconnecting");
        var room = await RoomOf(pods.B).CurrentAsync(deck);
        room.State.ShouldBe(CaptionsRunState.Reconnecting);
        room.ReconnectDeadlineMs.ShouldBe(_clock.GetUtcNow().ToUnixTimeMilliseconds() + (long)CaptionsReconnectSweep.GRACE.TotalMilliseconds);
    }

    [Test]
    public async Task Room_WhenTurnedOffOnInstanceA_ShouldResetHistoryAndPipelineOnInstanceB()
    {
        await using var pods = await StartAsync();
        var (deck, _) = await LiveDeckAsync(pods);
        var speaker = await PhoneAsync(pods.B, deck, "k-b");
        var presenter = await PresenterAsync(pods.A, deck);
        await speaker.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        await speaker.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Remembered"));
        var group = AudienceSlideGroups.Name(deck, "en");
        await _added.Lines.WhenAsync(lines => lines.Any(line => line.Group == group)).BoundedAsync();
        var pipelineOnB = (TranslatingCaptionPipeline)pods.B.Services.GetRequiredService<ICaptionPipeline>();
        var historyOnB = pods.B.Services.GetRequiredService<ICaptionHistory>();
        (await historyOnB.RecentAsync(deck, group)).Count.ShouldBe(1);
        pipelineOnB.FootprintOf(deck).ShouldNotBeNull();
        // Subscribed after the pipeline's own handler, and handlers run in order: once this one ran, the pipeline's has.
        var handled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        using var after = pods.B.Services.GetRequiredService<IPodSignals>().Subscribe<CaptionsRoomChanged>(_ =>
        {
            handled.TrySetResult();
            return Task.CompletedTask;
        });

        await presenter.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("off"));
        await handled.Task.BoundedAsync();

        pipelineOnB.FootprintOf(deck).ShouldBeNull();
        (await historyOnB.RecentAsync(deck, group)).ShouldBeEmpty();
        (await RoomOf(pods.B).CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Off);
    }

    private static ICaptionsRoom RoomOf(TwoInstances.Instance instance) => instance.Services.GetRequiredService<ICaptionsRoom>();

    private Task<TwoInstances> StartAsync()
        => TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            FakeAudienceSessions.AddTo(services);
            FakeAudienceRelay.AddTo(services);
            services.AddSingleton(SHORT_BEATS);
            // The gate with a note of when a caller asks for it, so a test knows a join has reached the gate and is not racing it.
            services.AddSingleton<CaptionsDeckGate>().AddSingleton<SignallingCaptionsDeckGate>()
                .AddSingleton<ICaptionsDeckGate>(provider => provider.GetRequiredService<SignallingCaptionsDeckGate>());
            // The real history, with a note of every line once it is stored, so a test waits for the store and not for a delay.
            services.AddSingleton<ICaptionHistory>(provider => new TrackedHistory.Wrapper(ActivatorUtilities.CreateInstance<CaptionHistory>(provider), _added));
        });

    // A deck Sam owns, live under a fresh code on both pods.
    private static async Task<(string Deck, string Code)> LiveDeckAsync(TwoInstances pods)
    {
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var deck = await SharingApi.CreateDeckAsync(owner, "Caption talk");
        var code = Random.Shared.Next(100000, 1000000).ToString(System.Globalization.CultureInfo.InvariantCulture);
        foreach (var instance in new[] { pods.A, pods.B })
        {
            instance.Services.GetRequiredService<FakeAudienceSessions>().Set(code, deck, $"s{code}", AudiencePhase.Live);
            instance.Services.GetRequiredService<FakeAudienceRelay>().Set(new AudienceState(deck, 1, AudiencePhase.Live, null, 0, null, null, null) { Group = AudienceSlideGroups.Name(deck, "en") });
        }
        return (deck, code);
    }

    private async Task<GuestClient> GuestAsync(TwoInstances.Instance instance, string code)
    {
        var guest = await GuestClient.ConnectAsync(instance.Factory);
        _connections.Add(guest);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        return guest;
    }

    private async Task<PresentationStates> PhoneAsync(TwoInstances.Instance instance, string deck, string clientId)
    {
        var states = await PresentationStates.ConnectAsync(instance.Factory, TestUser.Sam);
        _connections.Add(states);
        await states.JoinAsync(deck, clientId, role: "phone");
        return states;
    }

    private async Task<PresentationStates> PresenterAsync(TwoInstances.Instance instance, string deck)
    {
        var states = await PresentationStates.ConnectAsync(instance.Factory, TestUser.Sam);
        _connections.Add(states);
        await states.JoinAsync(deck, "k-presenter", role: "presenter");
        return states;
    }

    private static object Segment(long seq, string kind, string text)
        => new { seq, kind, lang = "en", slide = 1, heardAtMs = 1764412347912L, sttMs = 240, text, sttModel = "parakeet-tdt-0.6b-v3-int8", confidence = 0.9 };

    private static object Update(string state) => new { state, listening = new[] { "en" }, keepTranscript = false, pausedBy = (string?)null };

    private static async Task<JsonElement> NextOfTypeAsync(GuestClient guest, string type)
    {
        while (true)
        {
            var frame = await guest.NextAudienceAsync();
            if (frame.GetProperty("type").GetString() == type)
            {
                return frame;
            }
        }
    }

    // The lines the history stored, on either pod, in order.
    private sealed class TrackedHistory
    {
        private readonly TaskCompletionSource _stored = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private bool _hold;

        public CollectedItems<CaptionLine> Lines { get; } = new();

        // Completes when the held line is stored.
        public Task Stored => _stored.Task;

        // The next stored line waits, after its store, until Release: the pipeline is then between the store and the publish.
        public void HoldAfterStore() => _hold = true;

        public void Release() => _release.TrySetResult();

        private async Task HoldAsync()
        {
            if (_hold)
            {
                _hold = false;
                _stored.TrySetResult();
                await _release.Task.BoundedAsync();
            }
        }

        public sealed class Wrapper(ICaptionHistory inner, TrackedHistory tracked) : ICaptionHistory
        {
            public async Task AddAsync(CaptionLine line, Guid runId)
            {
                await inner.AddAsync(line, runId);
                tracked.Lines.Add(line);
                await tracked.HoldAsync();
            }

            public Task<IReadOnlyList<CaptionLine>> RecentAsync(string deckId, string group) => inner.RecentAsync(deckId, group);
        }
    }
}
