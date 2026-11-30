using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The captions room's rules on /hubs/deck (SW-884 L1, L2) and the phone-control rules (D41): late lines, the run across a
// pause, a speaker who drops and rejoins, the ten-minute sweep, the catch-up on join, and who may move the presentation.
// Sam owns every deck; every phone is Sam on its own connection, told apart by its clientId.
[TestFixture]
[CancelAfter(60000)]
public class CaptionsRoomTests : ApiTestFixture
{
    private readonly List<IAsyncDisposable> _connections = [];
    private int _codes = 400000;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeAudienceSessions.AddTo(services);
        FakeAudienceRelay.AddTo(services);
        // Decorators over the real gate and registry (see their files): a test learns that a hub call is queued on the gate, and can
        // replace a phone's connection between two reads of it.
        services.AddSingleton<CaptionsDeckGate>().AddSingleton<SignallingCaptionsDeckGate>()
            .AddSingleton<ICaptionsDeckGate>(provider => provider.GetRequiredService<SignallingCaptionsDeckGate>());
        services.AddSingleton<Presentations>().AddSingleton<ReplacingPresentations>()
            .AddSingleton<IPresentations>(provider => provider.GetRequiredService<ReplacingPresentations>());
    };

    [TearDown]
    public async Task DisconnectAsync()
    {
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    // ---- the room

    [Test]
    public async Task SendCaption_WhenSeqBelowLastFinal_ShouldDropSilently()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(5, "final", "Five"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(3, "final", "Three, late"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(6, "final", "Six"));

        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(5);
        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(6);
    }

    // A partial and its final share a seq: a partial at or below the last final's seq is the old phrase again and is dropped,
    // and a final at the same seq is a repeat and is dropped as well (SendCaption_WhenSameFinalSentTwice_ShouldReachGuestOnce). A higher partial goes through.
    [Test]
    public async Task SendCaption_WhenPartialSeqEqualsLastFinal_ShouldDropIt()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(5, "final", "Five"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(5, "partial", "Fiv"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(4, "partial", "Fou"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(6, "partial", "Si"));

        var first = await NextOfTypeAsync(guest, "caption");
        first.GetProperty("seq").GetInt64().ShouldBe(5);
        first.GetProperty("kind").GetString().ShouldBe("final");
        var second = await NextOfTypeAsync(guest, "caption");
        second.GetProperty("seq").GetInt64().ShouldBe(6);
        second.GetProperty("kind").GetString().ShouldBe("partial");
    }

    [Test]
    public async Task SendCaption_WhenSameFinalSentTwice_ShouldReachGuestOnce()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(5, "final", "Five"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(5, "final", "Five"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(6, "final", "Six"));

        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(5);
        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(6);
    }

    [Test]
    public async Task SendCaption_WhenRunStartsAboveOne_ShouldReachGuest()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(41, "final", "After an engine restart"));

        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(41);
    }

    [Test]
    public async Task SendCaption_WhenPaused_ShouldRefuseCaptionsNotLive()
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("paused", "speaker"));

        var refused = await Should.ThrowAsync<HubException>(() => phone.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Hello")));

        refused.Message.ShouldContain("captions_not_live", Case.Sensitive);
    }

    [Test]
    public async Task SetCaptions_WhenPausedThenLiveAgain_ShouldKeepTheRun()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(5, "final", "Five"));
        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(5);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("paused", "speaker"));
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(4, "final", "Four, late"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(7, "final", "Seven"));

        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(7);
    }

    [Test]
    public async Task SetCaptions_WhenOffThenLiveAgain_ShouldStartANewRun()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(5, "final", "Five"));
        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(5);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("off"));
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(2, "final", "Two, a new run"));

        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(2);
    }

    [Test]
    public async Task Disconnect_WhenSpeakerLeaves_ShouldSendReconnecting()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live", keepTranscript: true));
        _ = await NextOfTypeAsync(guest, "captionsState");

        await phone.Connection.StopAsync();

        var seen = await NextOfTypeAsync(guest, "captionsState");
        seen.GetProperty("state").GetString().ShouldBe("reconnecting");
        seen.GetProperty("listening").EnumerateArray().Select(l => l.GetString()).ShouldBe(["en"]);
    }

    [Test]
    public async Task LeavePresentation_WhenSpeakerLeaves_ShouldSendReconnectingAndSweepIt()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");

        await phone.Connection.InvokeAsync("LeavePresentation", deck);

        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("reconnecting");
        Clock.Advance(CaptionsReconnectSweep.GRACE);
        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("off");
        (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Off);
    }

    [Test]
    public async Task Disconnect_WhenAnotherPhoneLeaves_ShouldLeaveTheRoomAlone()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var speaker = await PhoneAsync(deck, "k-a");
        var other = await PhoneAsync(deck, "k-b");
        await speaker.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");

        await other.Connection.StopAsync();
        await speaker.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Still live"));

        (await NextOfTypeAsync(guest, "caption")).GetProperty("text").GetString().ShouldBe("Still live");
        (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Live);
    }

    [Test]
    public async Task Sweep_WhenReconnectingTenMinutes_ShouldTurnOff()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        await phone.Connection.StopAsync();
        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("reconnecting");

        Clock.Advance(CaptionsReconnectSweep.GRACE - TimeSpan.FromSeconds(1));
        Clock.Advance(TimeSpan.FromSeconds(1));

        var off = await NextOfTypeAsync(guest, "captionsState");
        off.GetProperty("state").GetString().ShouldBe("off");
        (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Off);
    }

    [Test]
    public async Task Sweep_WhenReconnectingUnderTenMinutes_ShouldKeepTheRoom()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        await phone.Connection.StopAsync();
        _ = await NextOfTypeAsync(guest, "captionsState");

        Clock.Advance(CaptionsReconnectSweep.GRACE - TimeSpan.FromSeconds(1));

        (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Reconnecting);
    }

    // Adversarial: the speaker comes back (same clientId, a new connection) and sets the room again before the sweep fires; the
    // sweep, firing afterwards, finds a live room and does nothing.
    [Test]
    public async Task Sweep_WhenSpeakerRejoinsBeforeItFires_ShouldLeaveTheRoomLive()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        await phone.Connection.StopAsync();
        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("reconnecting");
        Clock.Advance(CaptionsReconnectSweep.GRACE - TimeSpan.FromSeconds(1));
        var back = await PhoneAsync(deck, "k-a");
        await back.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("live");

        Clock.Advance(TimeSpan.FromMinutes(1));
        await back.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Still here"));

        (await NextOfTypeAsync(guest, "caption")).GetProperty("text").GetString().ShouldBe("Still here");
        (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Live);
    }

    // Adversarial: the sweep fires at the instant the speaker rejoins but has not yet set the room (the room is still
    // Reconnecting): the room goes off, and the speaker's SetCaptions then starts a new run.
    [Test]
    public async Task Sweep_WhenItFiresBeforeSpeakerSetsTheRoom_ShouldTurnOffAndLetSpeakerStartAgain()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        await phone.Connection.StopAsync();
        _ = await NextOfTypeAsync(guest, "captionsState");
        var back = await PhoneAsync(deck, "k-a");

        Clock.Advance(CaptionsReconnectSweep.GRACE);
        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("off");
        await back.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("live");
    }

    [Test]
    public async Task JoinAudience_WhenCaptionsPaused_ShouldSendCurrentStateToCaller()
    {
        var (deck, code) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("paused", "leftApp"));

        var guest = await GuestAsync(code);

        var seen = await NextOfTypeAsync(guest, "captionsState");
        seen.GetProperty("state").GetString().ShouldBe("paused");
        seen.GetProperty("pausedBy").GetString().ShouldBe("leftApp");
    }

    // The catch-up is read and sent under the deck's captions gate. With the gate held (a change in flight), the join queues on it
    // (the signalling gate decorator says so, no timing). The guarantee is about where the guest ends up, not the exact frames: events
    // published before the join are delivered through the audience bus's pump or the pod signal asynchronously, so the guest may
    // receive an older state (and the changed one twice) while it joins, on any tier. What never happens is a stale state after the
    // newer one: the guest sees paused (from its catch-up, and again from the change published while it queued) and then only the
    // later change, which is the last frame.
    [Test]
    public async Task JoinAudience_WhenGateHeldAndRoomChanges_ShouldSendTheNewerStateAndNoStaleOneAfter()
    {
        var (deck, code) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        var gate = Factory.Services.GetRequiredService<CaptionsDeckGate>();
        var room = Factory.Services.GetRequiredService<ICaptionsRoom>();
        // The bus delivers in order and asynchronously: a first guest that has received a later marker proves the live state published
        // above has been delivered, so it cannot reach the second guest after that guest has joined.
        var first = await GuestAsync(code);
        await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync((await room.CurrentAsync(deck) with { Listening = ["en", "de"] }).ToEvent(deck));
        JsonElement seen;
        do
        {
            seen = await NextOfTypeAsync(first, "captionsState");
        }
        while (seen.GetProperty("listening").GetArrayLength() != 2);
        var guest = await GuestClient.ConnectAsync(Factory);
        _connections.Add(guest);
        Task<JsonElement> join;
        await using (await gate.LockAsync(deck))
        {
            var queued = Factory.Services.GetRequiredService<SignallingCaptionsDeckGate>().NextLockRequestedAsync(deck);
            join = guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
            // A join that does not wait for the gate finishes (and sends its catch-up) while the gate is held, so it wins this race.
            (await Task.WhenAny(join, queued)).ShouldBeSameAs(queued);
            var paused = await room.SetAsync(deck, (await room.CurrentAsync(deck)) with { State = CaptionsRunState.Paused, PausedBy = CaptionsPausedBy.Speaker });
            await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(paused.ToEvent(deck));
        }
        await join;
        // Marks the end of what the guest was sent: a later change, after the join and its catch-up have finished. Its listening list
        // tells it from the live state the room was in before.
        var resumed = await room.SetAsync(deck, (await room.CurrentAsync(deck)) with { State = CaptionsRunState.Live, PausedBy = null, Listening = ["en", "fr"] });
        await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(resumed.ToEvent(deck));

        var states = new List<string?>();
        while (true)
        {
            var frame = await NextOfTypeAsync(guest, "captionsState");
            var state = frame.GetProperty("state").GetString();
            if (state == "live" && frame.GetProperty("listening").GetArrayLength() == 2)
            {
                break;
            }
            states.Add(state);
        }
        // Before the marker only the changed state, never the older live one the room had before.
        states.ShouldNotBeEmpty();
        states.ShouldAllBe(state => state == "paused");
    }

    [Test]
    public async Task JoinAudience_WhenCaptionsOff_ShouldSendNoCaptionsState()
    {
        var (deck, code) = await LiveDeckAsync();

        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("live");
    }

    [Test]
    public async Task WatchAudience_WhenCaptionsLive_ShouldSendCurrentStateToCaller()
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        var watcher = await PhoneConnectedAsync();
        var seen = Channel.CreateUnbounded<JsonElement>();
        watcher.Connection.On<JsonElement>(DeckHub.AUDIENCE_EVENT_METHOD, e => seen.Writer.TryWrite(e));

        await watcher.Connection.InvokeAsync("WatchAudience", deck);

        var state = await NextAsync(seen);
        state.GetProperty("type").GetString().ShouldBe("captionsState");
        state.GetProperty("state").GetString().ShouldBe("live");
    }

    // ---- control

    [Test]
    public async Task Join_WhenNoPhoneHoldsControl_ShouldMakeThePhoneTheHolder()
    {
        var (deck, _) = await LiveDeckAsync();

        var phone = await PhoneAsync(deck, "k-a");

        (await phone.Controls.UntilAsync("k-a")).ClientId.ShouldBe("k-a");
        (await ControlOfAsync(deck)).ClientId.ShouldBe("k-a");
        await phone.UpdateAsync(deck, 1, 0);
    }

    [Test]
    public async Task Join_WhenAnotherPhoneHolds_ShouldJoinReadOnlyAndTellTheCallerWhoHolds()
    {
        var (deck, _) = await LiveDeckAsync();
        _ = await PhoneAsync(deck, "k-a");

        var second = await PhoneAsync(deck, "k-b");

        (await second.Controls.UntilAsync("k-a")).ClientId.ShouldBe("k-a");
        (await ControlOfAsync(deck)).ClientId.ShouldBe("k-a");
        var refused = await Should.ThrowAsync<HubException>(() => second.UpdateAsync(deck, 1, 0));
        refused.Message.ShouldContain("not_in_control", Case.Sensitive);
    }

    [Test]
    public async Task Join_WhenHolderRejoinsAfterReconnect_ShouldKeepControl()
    {
        var (deck, _) = await LiveDeckAsync();
        var first = await PhoneAsync(deck, "k-a");
        var rival = await PhoneAsync(deck, "k-b");
        await first.Connection.StopAsync();
        await rival.Controls.UntilAsync(null);

        var back = await PhoneAsync(deck, "k-a");

        (await back.Controls.UntilAsync("k-a")).ClientId.ShouldBe("k-a");
        await back.UpdateAsync(deck, 1, 0);
    }

    // The new connection joins before the old one's close has been seen: same clientId, so the entry is replaced and control stays.
    [Test]
    public async Task Join_WhenHolderRejoinsWhileOldConnectionStillOpen_ShouldKeepControl()
    {
        var (deck, _) = await LiveDeckAsync();
        await PhoneAsync(deck, "k-a");
        var rival = await PhoneAsync(deck, "k-b");

        var back = await PhoneAsync(deck, "k-a");

        (await back.Controls.UntilAsync("k-a")).ClientId.ShouldBe("k-a");
        await back.UpdateAsync(deck, 1, 0);
        await Should.ThrowAsync<HubException>(() => rival.UpdateAsync(deck, 1, 0));
    }

    [Test]
    public async Task TakeControl_WhenAnotherPhoneHolds_ShouldMoveControlAndTellTheGroup()
    {
        var (deck, _) = await LiveDeckAsync();
        var first = await PhoneAsync(deck, "k-a");
        var second = await PhoneAsync(deck, "k-b");

        var taken = await second.Connection.InvokeAsync<JsonElement>("TakeControl", deck);

        taken.GetProperty("control").GetProperty("clientId").GetString().ShouldBe("k-b");
        (await first.Controls.UntilAsync("k-b")).ClientId.ShouldBe("k-b");
        await second.UpdateAsync(deck, 1, 0);
        var refused = await Should.ThrowAsync<HubException>(() => first.UpdateAsync(deck, 1, 0));
        refused.Message.ShouldContain("not_in_control", Case.Sensitive);
    }

    [Test]
    public async Task TakeControl_WhenCallerAlreadyHolds_ShouldSendNothingToTheGroup()
    {
        var (deck, _) = await LiveDeckAsync();
        var first = await PhoneAsync(deck, "k-a");
        var second = await PhoneAsync(deck, "k-b");

        await first.Connection.InvokeAsync<JsonElement>("TakeControl", deck);
        await second.Connection.InvokeAsync<JsonElement>("TakeControl", deck);

        (await first.Controls.HistoryUntilAsync("k-b")).ShouldBe(["k-a", "k-a", "k-b"]);
    }

    [TestCase("UpdatePresentation")]
    [TestCase("SetTimer")]
    [TestCase("SendCaption")]
    [TestCase("SetCaptions")]
    public async Task Call_WhenPhoneIsNotInControl_ShouldRefuseNotInControl(string method)
    {
        var (deck, code) = await LiveDeckAsync();
        var holder = await PhoneAsync(deck, "k-a");
        await holder.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        var guest = await GuestAsync(code);
        _ = await NextOfTypeAsync(guest, "captionsState");
        var reader = await PhoneAsync(deck, "k-b");

        var refused = await Should.ThrowAsync<HubException>(() => method switch
        {
            "UpdatePresentation" => reader.Connection.InvokeAsync<JsonElement>(method, deck, new { slide = 1, step = 0, black = false, skipDeepDives = false }),
            "SetTimer" => reader.Connection.InvokeAsync<JsonElement>(method, deck, "pause"),
            "SendCaption" => reader.Connection.InvokeAsync(method, deck, Segment(1, "final", "Not mine")),
            _ => reader.Connection.InvokeAsync<JsonElement>(method, deck, Update("off")),
        });

        refused.Message.ShouldContain("not_in_control", Case.Sensitive);
        (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Live);
        await holder.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Held"));
        (await NextOfTypeAsync(guest, "caption")).GetProperty("text").GetString().ShouldBe("Held");
    }

    [Test]
    public async Task Call_WhenCallerIsAPresenterWindow_ShouldNeverBeRefusedForControl()
    {
        var (deck, _) = await LiveDeckAsync();
        _ = await PhoneAsync(deck, "k-a");
        var presenter = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        _connections.Add(presenter);
        await presenter.JoinAsync(deck, "k-window", role: "presenter");

        await Should.NotThrowAsync(() => presenter.UpdateAsync(deck, 1, 0));
        await Should.NotThrowAsync(() => presenter.SetTimerAsync(deck, "pause"));
        var room = await presenter.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        room.GetProperty("state").GetString().ShouldBe("live");
    }

    [Test]
    public async Task Disconnect_WhenHolderLeaves_ShouldFreeControlAndTellTheGroup()
    {
        var (deck, _) = await LiveDeckAsync();
        var holder = await PhoneAsync(deck, "k-a");
        var other = await PhoneAsync(deck, "k-b");

        await holder.Connection.StopAsync();

        (await other.Controls.UntilAsync(null)).ClientId.ShouldBeNull();
        (await ControlOfAsync(deck)).ClientId.ShouldBeNull();
        var newcomer = await PhoneAsync(deck, "k-c");
        (await newcomer.Controls.UntilAsync("k-c")).ClientId.ShouldBe("k-c");
    }

    [Test]
    public async Task ListLive_WhenAPhoneHoldsControl_ShouldNameTheHolderInControl()
    {
        var (deck, _) = await LiveDeckAsync();
        var presenter = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        _connections.Add(presenter);
        await presenter.JoinAsync(deck, "k-window", role: "presenter");
        var before = await InControlInListAsync(deck);
        _ = await PhoneAsync(deck, "k-a", label: "Sam's phone");

        var after = await InControlInListAsync(deck);

        before.ShouldBeNull();
        after.ShouldNotBeNullOrEmpty();
    }

    [Test]
    public async Task TakeControl_WhenAnotherPhoneIsSpeaking_ShouldPauseCaptionsHandedOver()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var first = await PhoneAsync(deck, "k-a");
        var second = await PhoneAsync(deck, "k-b");
        await first.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");

        var taken = await second.Connection.InvokeAsync<JsonElement>("TakeControl", deck);

        var seen = await NextOfTypeAsync(guest, "captionsState");
        seen.GetProperty("state").GetString().ShouldBe("paused");
        seen.GetProperty("pausedBy").GetString().ShouldBe("handedOver");
        seen.GetProperty("speakerName").GetString().ShouldBe(taken.GetProperty("control").GetProperty("name").GetString());
        taken.GetProperty("captions").GetProperty("pausedBy").GetString().ShouldBe("handedOver");
        var refused = await Should.ThrowAsync<HubException>(() => second.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Not started")));
        refused.Message.ShouldContain("captions_not_live", Case.Sensitive);
    }

    [Test]
    public async Task TakeControl_WhenCallerIsTheSpeaker_ShouldLeaveCaptionsAlone()
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck, "k-a");
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        var taken = await phone.Connection.InvokeAsync<JsonElement>("TakeControl", deck);

        taken.GetProperty("captions").GetProperty("state").GetString().ShouldBe("live");
    }

    [Test]
    public async Task TakeControl_WhenCaptionsAreOff_ShouldLeaveThemOff()
    {
        var (deck, _) = await LiveDeckAsync();
        _ = await PhoneAsync(deck, "k-a");
        var second = await PhoneAsync(deck, "k-b");

        var taken = await second.Connection.InvokeAsync<JsonElement>("TakeControl", deck);

        taken.GetProperty("captions").GetProperty("state").GetString().ShouldBe("off");
    }

    [Test]
    public async Task TakeControl_WhenNewHolderStartsCaptions_ShouldStartANewRunWhoseSeqRestarts()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var first = await PhoneAsync(deck, "k-a");
        var second = await PhoneAsync(deck, "k-b");
        await first.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        await first.Connection.InvokeAsync("SendCaption", deck, Segment(90, "final", "Ninety"));
        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(90);
        await second.Connection.InvokeAsync<JsonElement>("TakeControl", deck);
        await second.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        await second.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "One, from the new phone"));

        (await NextOfTypeAsync(guest, "caption")).GetProperty("seq").GetInt64().ShouldBe(1);
    }

    // ---- adversarial

    [Test]
    public async Task Join_WhenTwoPhonesJoinAtOnce_ShouldGiveControlToExactlyOne()
    {
        var (deck, _) = await LiveDeckAsync();
        var a = await PhoneConnectedAsync("k-a");
        var b = await PhoneConnectedAsync("k-b");

        await Task.WhenAll(a.JoinAsync(deck, "k-a", role: "phone"), b.JoinAsync(deck, "k-b", role: "phone"));

        var holder = (await ControlOfAsync(deck)).ClientId;
        holder.ShouldBeOneOf("k-a", "k-b");
        var winner = holder == "k-a" ? a : b;
        var loser = holder == "k-a" ? b : a;
        await winner.UpdateAsync(deck, 1, 0);
        await Should.ThrowAsync<HubException>(() => loser.UpdateAsync(deck, 1, 0));
    }

    [Test]
    public async Task TakeControl_WhenRacingTheHoldersDisconnect_ShouldEndWithTheTakerInControl()
    {
        var (deck, _) = await LiveDeckAsync();
        var holder = await PhoneAsync(deck, "k-a");
        var taker = await PhoneAsync(deck, "k-b");

        await Task.WhenAll(holder.Connection.StopAsync(), taker.Connection.InvokeAsync<JsonElement>("TakeControl", deck));

        (await taker.Controls.UntilAsync("k-b")).ClientId.ShouldBe("k-b");
        (await taker.UpdateAsync(deck, 1, 0)).GetProperty("slide").GetInt32().ShouldBe(1);
        (await ControlOfAsync(deck)).ClientId.ShouldBe("k-b");
    }

    // Adversarial: the old holder's SetCaptions was sent before the take but reaches the hub after it. It is refused and the
    // handed-over room is untouched.
    [Test]
    public async Task SetCaptions_WhenOldHolderSendsItAfterTheTake_ShouldRefuseAndLeaveRoomHandedOver()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var old = await PhoneAsync(deck, "k-a");
        var taker = await PhoneAsync(deck, "k-b");
        await old.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        await taker.Connection.InvokeAsync<JsonElement>("TakeControl", deck);
        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("pausedBy").GetString().ShouldBe("handedOver");

        var refused = await Should.ThrowAsync<HubException>(() => old.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live")));

        refused.Message.ShouldContain("not_in_control", Case.Sensitive);
        var room = (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck));
        room.State.ShouldBe(CaptionsRunState.Paused);
        room.PausedBy.ShouldBe(CaptionsPausedBy.HandedOver);
    }

    // The gate is taken only after the caller is known to be presenting that deck: with the gate for the deck held, a caller who never
    // joined is still refused at once, so it never reaches the gate for an arbitrary deck id.
    [Test]
    public async Task Calls_WhenCallerNeverJoined_ShouldRefuseWithoutTakingTheGate()
    {
        var gate = Factory.Services.GetRequiredService<CaptionsDeckGate>();
        var stranger = await PhoneConnectedAsync("k-x");
        await using var held = await gate.LockAsync("unknown-deck");

        var send = await Should.ThrowAsync<HubException>(() => stranger.Connection.InvokeAsync("SendCaption", "unknown-deck", Segment(1, "final", "Hi")));
        var set = await Should.ThrowAsync<HubException>(() => stranger.Connection.InvokeAsync<JsonElement>("SetCaptions", "unknown-deck", Update("live")));
        var take = await Should.ThrowAsync<HubException>(() => stranger.Connection.InvokeAsync<JsonElement>("TakeControl", "unknown-deck"));
        var other = await Should.ThrowAsync<HubException>(() => stranger.Connection.InvokeAsync("SendCaption", "another-deck", Segment(1, "final", "Hi")));

        new[] { send, set, take, other }.ShouldAllBe(e => e.Message.Contains(DeckHub.NOT_PRESENTING, StringComparison.Ordinal));
    }

    // A phone's connection is replaced (a reconnect with the same clientId) after its call passed the first presenting check and queued on the
    // gate. Under the gate the role and control are read together, so the call is refused as not presenting (the wording of hub-captions.json),
    // never as a phone that merely lacks control, and the room is left alone.
    [Test]
    public async Task SendCaption_WhenConnectionIsReplacedWhileQueuedOnTheGate_ShouldRefuseNotPresenting()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var old = await PhoneAsync(deck, "k-a");
        await old.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        var gate = Factory.Services.GetRequiredService<CaptionsDeckGate>();
        Task send;
        await using (await gate.LockAsync(deck))
        {
            var queued = Factory.Services.GetRequiredService<SignallingCaptionsDeckGate>().NextLockRequestedAsync(deck);
            send = old.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Too late"));
            await queued;
            _ = await PhoneAsync(deck, "k-a");
        }

        var refused = await Should.ThrowAsync<HubException>(() => send);

        var contract = JsonSerializer.Deserialize<JsonElement>(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "..", "hub-captions.json")));
        var notPresenting = contract.GetProperty("refusals").GetProperty("notPresenting").GetString();
        notPresenting.ShouldNotBeNull();
        refused.Message.ShouldEndWith(notPresenting, Case.Sensitive);
        refused.Message.ShouldNotContain(DeckHub.NOT_IN_CONTROL, Case.Sensitive);
        (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck)).State.ShouldBe(CaptionsRunState.Live);
    }

    // Inside the gate the role and the control are one read (RoleAndControlAsync), so no second read of the connection can fall
    // after a replacement. The registry's RoleOfAsync is hooked to replace the phone's connection after it answers; the hook is set
    // once the call is queued on the gate (the check before the gate has run by then), so it fires only if the in-gate check calls
    // RoleOfAsync. It must not: the caption goes through, and a check that read the role first and the control after would see the old
    // connection lose control in between and refuse it.
    [Test]
    public async Task SendCaption_WhenInGateCheckIsOneRead_ShouldNotBeSplitByAReplacementBetweenReads()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var old = await PhoneAsync(deck, "k-a");
        await old.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");
        var gate = Factory.Services.GetRequiredService<CaptionsDeckGate>();
        var registry = Factory.Services.GetRequiredService<ReplacingPresentations>();
        var replaced = false;
        Task send;
        await using (await gate.LockAsync(deck))
        {
            var queued = Factory.Services.GetRequiredService<SignallingCaptionsDeckGate>().NextLockRequestedAsync(deck);
            send = old.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Read once"));
            await queued;
            registry.AfterRoleOfAsync = async (_, _) =>
            {
                registry.AfterRoleOfAsync = null;
                replaced = true;
                _ = await PhoneAsync(deck, "k-a");
            };
        }

        try
        {
            await send;
        }
        finally
        {
            // The fixture is shared: on the passing path the hook never fires, so disarm it here.
            registry.AfterRoleOfAsync = null;
        }

        replaced.ShouldBeFalse();
        (await NextOfTypeAsync(guest, "caption")).GetProperty("text").GetString().ShouldBe("Read once");
    }

    [Test]
    public async Task Gate_WhenCallsFinish_ShouldReleaseTheDecksLock()
    {
        var (deck, _) = await LiveDeckAsync();
        var gate = Factory.Services.GetRequiredService<CaptionsDeckGate>();
        var phone = await PhoneAsync(deck, "k-a");

        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Hi"));
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("off"));

        await using var taken = await gate.LockAsync(deck).BoundedAsync();
        taken.ShouldNotBeNull();
    }

    // ---- helpers

    private static object Segment(long seq, string kind, string text, string lang = "en")
        => new { seq, kind, lang, slide = 1, heardAtMs = 1764412347912L, sttMs = 240, text, sttModel = "parakeet-tdt-0.6b-v3-int8", confidence = 0.9 };

    private static object Update(string state, string? pausedBy = null, bool keepTranscript = false)
        => new { state, listening = new[] { "en" }, keepTranscript, pausedBy };

    private async Task<(string Deck, string Code)> LiveDeckAsync()
    {
        var deck = await SharingApi.CreateDeckAsync(Client, "Live deck");
        var code = Interlocked.Increment(ref _codes).ToString();
        Factory.Services.GetRequiredService<FakeAudienceSessions>().Set(code, deck, "live-session", AudiencePhase.Live);
        Factory.Services.GetRequiredService<FakeAudienceRelay>().Set(
            new AudienceState(deck, 1, AudiencePhase.Live, new AudienceSlide(1, 2, "title", JsonDocument.Parse("""{"title":"Hi"}""").RootElement.Clone(), 0, 0, false), 0, null, null, null)
            {
                Group = AudienceSlideGroups.Name(deck, "en"),
            });
        return (deck, code);
    }

    private async Task<GuestClient> GuestAsync(string code)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        _connections.Add(guest);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        return guest;
    }

    private async Task<Phone> PhoneConnectedAsync(string clientId = "k-phone")
    {
        var states = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        _connections.Add(states);
        var phone = new Phone(states, clientId);
        return phone;
    }

    private async Task<Phone> PhoneAsync(string deck, string clientId, string label = PresentationStates.LABEL)
    {
        var phone = await PhoneConnectedAsync(clientId);
        await phone.JoinAsync(deck, clientId, role: "phone", label: label);
        return phone;
    }

    private async Task<PresentationControlView> ControlOfAsync(string deck)
    {
        var control = await Factory.Services.GetRequiredService<SlideWorks.WebApi.Realtime.Presenting.IPresentations>().ControlAsync(deck);
        return new PresentationControlView(control.ClientId, control.Name);
    }

    private async Task<string?> InControlInListAsync(string deck)
    {
        var view = await Client.GetFromJsonAsync<JsonElement>("/api/presentations");
        var row = view.GetProperty("presentations").EnumerateArray().First(p => p.GetProperty("deckId").GetString() == deck);
        return row.TryGetProperty("inControl", out var name) && name.ValueKind == JsonValueKind.String ? name.GetString() : null;
    }

    private static async Task<JsonElement> NextAsync(Channel<JsonElement> channel)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        return await channel.Reader.ReadAsync(timeout.Token);
    }

    // The next audience event of a type; the others before it are skipped.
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

    private static async Task<JsonElement> NextOfTypeAsync(Channel<JsonElement> channel, string type)
    {
        var frame = await NextAsync(channel);
        return frame.GetProperty("type").GetString() == type ? frame : await NextOfTypeAsync(channel, type);
    }

    private sealed record PresentationControlView(string? ClientId, string? Name);

    // A phone connection and the "presentationControl" messages it has received.
    private sealed class Phone
    {
        private readonly PresentationStates _states;

        public Phone(PresentationStates states, string clientId)
        {
            _states = states;
            ClientId = clientId;
            var channel = Channel.CreateUnbounded<JsonElement>();
            states.Connection.On<JsonElement>(DeckHub.PRESENTATION_CONTROL_METHOD, e => channel.Writer.TryWrite(e));
            Controls = new ControlFeed(channel);
        }

        public string ClientId { get; }

        public HubConnection Connection => _states.Connection;

        public ControlFeed Controls { get; }

        public Task<JsonElement> JoinAsync(string deck, string clientId, string role, string label = PresentationStates.LABEL)
            => _states.JoinAsync(deck, clientId, role, label: label);

        public Task<JsonElement> UpdateAsync(string deck, int slide, int step) => _states.UpdateAsync(deck, slide, step);
    }

    private sealed class ControlFeed(Channel<JsonElement> channel)
    {
        // Reads until a message names this holder (null: nobody), skipping the others; a join sends both the group and the caller one.
        public async Task<PresentationControlView> UntilAsync(string? clientId) => (await ReadUntilAsync(clientId))[^1];

        public async Task<IReadOnlyList<string?>> HistoryUntilAsync(string? clientId) => (await ReadUntilAsync(clientId)).Select(v => v.ClientId).ToList();

        private async Task<List<PresentationControlView>> ReadUntilAsync(string? clientId)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            var seen = new List<PresentationControlView>();
            while (true)
            {
                var e = await channel.Reader.ReadAsync(timeout.Token);
                seen.Add(new PresentationControlView(
                    e.TryGetProperty("clientId", out var c) && c.ValueKind == JsonValueKind.String ? c.GetString() : null,
                    e.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String ? n.GetString() : null));
                if (seen[^1].ClientId == clientId)
                {
                    return seen;
                }
            }
        }
    }
}
