using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.RateLimits;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.Presenting;
using System.Security.Claims;

namespace SlideWorks.WebApi.Realtime;

// /hubs/deck: the realtime transport for IDeckEvents, over WebSockets, with Server-Sent Events and long polling as the fallbacks guests' networks need (D7; Program.cs maps them). A client calls
// JoinDeck(deckId) and from then on receives that deck's events as "deckEvent" messages whose payload is the DeckEvent
// JSON (src/SlideWorks.Client/src/realtime/deckEvents.ts). It receives nothing for a deck it has not joined.
// LeaveDeck(deckId) stops that deck's events; a closed connection leaves every deck. Joining twice is harmless.
//
// Anyone may connect (K1): a viewer of a deck shared by link has no session. The connection is authenticated by the
// session cookie when there is one, and JoinDeck decides who may follow which deck, refusing an unknown deck and a
// forbidden one with the same HubException so the two can't be told apart. CrossSiteWriteGuard refuses a negotiate or a
// connect that carries another site's Origin, so a page elsewhere can't follow decks with a viewer's cookie.
//
// Presenting (SW-4, P2): JoinPresentation, UpdatePresentation, SetTimer, SetCountdown, SetWheel,
// ReportCountdownSound and LeavePresentation. The hub only checks access and delegates to IPresentations with the caller's connection id; the
// registry owns the present:{deckId} groups and sends "presentationState". A closed connection leaves every
// presentation.
//
// Audience (SW-5, J4): a guest (anonymous, with the sw_guest cookie) calls JoinAudience(code) and receives "audienceEvent"
// messages for that deck's session; the owner calls WatchAudience(deckId) for the joined count. The hub only checks and
// delegates: IAudienceSessions finds the session and its phase, IAudienceRoster counts guests, IAudienceRelay composes
// the state, and IAudienceEvents carries what goes out. A closed connection leaves the roster.
//
// Polls (SW-6, V5): a guest who has answered a poll whose results show after answering calls WatchPoll(code) to join
// poll-results:{roundId}, the group that gets the round's tally with counts. IPollAnswers decides; the hub only checks the
// cookie and joins. Group membership ends with the connection, so a reconnected phone calls it again.
//
// Reading in (SW-886 K11): a live join, a language pick and a leave or disconnect each tell IReadingIn the deck's counts
// changed. That only marks the deck; the pump reads and publishes them later, so these calls never wait on it.
//
// Device sessions (K5): a phone connects with its swd_ secret (a bearer header, or the access_token query a WebSocket
// sends), and its connection is registered in DeviceConnections for as long as it is open, so ending the session drops it.
[AllowAnonymous]
public sealed class DeckHub(
    IDeckAccess access,
    IPresentations presentations,
    IAudienceSessions sessions,
    IAudienceRelay relay,
    IAudienceRoster roster,
    IJoinLookupLimiter limiter,
    IAudienceEvents audienceEvents,
    IPollAnswers pollAnswers,
    IDeckTranslations translations,
    IReadingIn readingIn,
    DeviceConnections deviceConnections,
    ICaptionsRoom captionsRoom,
    ICaptionPipeline captionPipeline,
    ICaptionsDeckGate captionsGate,
    ICaptionHistory captionHistory,
    CaptionsReconnectSweep sweep,
    GroupPlacement placement,
    IQuestionLanguageEvents questionLanguages,
    TimeProvider clock) : Hub
{
    // The caller is the hub connection's own principal, not the request's: under long polling a hub call runs after the
    // request that opened it has finished, so IHttpContextAccessor is empty by then.
    private ICurrentActor Actor => new PrincipalActor(Context.User ?? new ClaimsPrincipal());

    public const string PATH = "/hubs/deck";

    public const string EVENT_METHOD = "deckEvent";

    public const string DECK_NOT_FOUND = "Deck not found";

    // The server -> client message carrying a PresentationState (P1) to every connection in present:{deckId}.
    public const string PRESENTATION_STATE_METHOD = "presentationState";

    // UpdatePresentation's and SetTimer's refusal when the connection hasn't joined the deck's presentation (P2).
    public const string NOT_PRESENTING = "Not presenting";

    // SendCaption's and SetCaptions' refusals (L1), and the phone-control refusal (D41). The app matches the end of the error text.
    public const string CAPTIONS_NOT_LIVE = "captions_not_live";

    public const string BAD_CAPTION = "bad_caption";

    // The longest caption text SendCaption accepts, counted as sent (padding included); trimming is only for the empty-text check.
    public const int MAX_CAPTION_LENGTH = 500;

    // UpdatePresentation's, SetTimer's, SendCaption's and SetCaptions' refusal for a phone that is not in control.
    public const string NOT_IN_CONTROL = "not_in_control";

    // The server -> client message carrying the PresentationControl (D41) to every connection in present:{deckId}.
    public const string PRESENTATION_CONTROL_METHOD = "presentationControl";

    // The server -> client message carrying an AudienceEvent (J4).
    public const string AUDIENCE_EVENT_METHOD = "audienceEvent";

    // JoinAudience's refusals (J4). The guest-facing ones are exactly these strings.
    public const string NO_GUEST = "no_guest";

    public const string NO_SESSION = "no_session";

    public const string TOO_MANY_ATTEMPTS = "too_many_attempts";

    // WatchPoll's refusal (V5): this guest has no answer in an open round whose results show after answering, or the code
    // finds no such round. One refusal for both, so a caller learns nothing about a code it guessed.
    public const string NOT_ANSWERED = "not_answered";

    // SetLanguage's refusal (SW-883 K5): this connection hasn't joined the code's audience with JoinAudience.
    public const string NOT_JOINED = "not_joined";

    public static string GroupName(string deckId) => $"deck:{deckId}";

    // The group of a deck's presentation: its presenter and audience windows and phones (P2).
    public static string PresentationGroupName(string deckId) => $"present:{deckId}";

    // The caller must be able to view the deck (IDeckAccess.CanViewAsync), so an anonymous viewer follows a deck shared by
    // link. Events carry only the deck id: a connection that joined before its access was revoked learns only that the
    // deck changed, and its re-read through the API is refused (K9).
    public async Task JoinDeck(string deckId)
    {
        if (!await access.CanViewAsync(deckId, Actor))
        {
            throw new HubException(DECK_NOT_FOUND);
        }
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupName(deckId));
    }

    public Task LeaveDeck(string deckId) => Groups.RemoveFromGroupAsync(Context.ConnectionId, GroupName(deckId));

    // Only the deck's owner or a person with write (C5), signed in as a person, may join (D3, IDeckAccess.CanPresentAsync). Anyone else gets the same
    // refusal as JoinDeck, before anything changes.
    public async Task<PresentationJoined> JoinPresentation(
        string deckId,
        string clientId,
        PresentationRole role,
        string label,
        string timeZone,
        PresentationResume? resume)
    {
        if (!await access.CanPresentAsync(deckId, Actor))
        {
            throw new HubException(DECK_NOT_FOUND);
        }
        var joined = await presentations.JoinAsync(Context.ConnectionId, deckId, clientId, role, label, timeZone, resume, Actor.Name);
        // The caller learns who holds control right after each join (D41), whether or not it changed.
        await Clients.Caller.SendAsync(PRESENTATION_CONTROL_METHOD, await presentations.ControlAsync(deckId));
        return joined;
    }

    // Only a connection that joined the presentation may move it; the registry refuses the rest with NOT_PRESENTING.
    public Task<PresentationState> UpdatePresentation(string deckId, PresentationUpdate update)
        => presentations.UpdateAsync(Context.ConnectionId, deckId, update);

    public Task<PresentationState> SetTimer(string deckId, TimerCommand command)
        => presentations.SetTimerAsync(Context.ConnectionId, deckId, command);

    public Task<PresentationState> SetCountdown(string deckId, CountdownRequest request)
        => presentations.SetCountdownAsync(Context.ConnectionId, deckId, request);

    public Task<PresentationState> SetWheel(string deckId, WheelRequest request)
        => presentations.SetWheelAsync(Context.ConnectionId, deckId, request);

    public Task<PresentationState> ReportCountdownSound(string deckId, bool blocked)
        => presentations.ReportCountdownSoundAsync(Context.ConnectionId, deckId, blocked);

    // Captions from the speaker's phone (SW-884 L1). The caller must have joined the deck's presentation as a phone or presenter
    // on this connection (NOT_PRESENTING otherwise), and a phone must hold control (NOT_IN_CONTROL). A refused call changes and
    // sends nothing. A segment at or below the seq of the run's last final is a late or repeated line: it is dropped without a word. Seq keeps
    // rising across engine restarts, so a run's first seq is never assumed to be 1: only a seq at or below the last final's is stale.
    public async Task SendCaption(string deckId, CaptionSegment segment)
    {
        await RequirePresentingAsync(deckId, phoneOnly: false);
        await using (await captionsGate.LockAsync(deckId))
        {
            await RequireSpeakerAsync(deckId);
            if (string.IsNullOrWhiteSpace(segment.Text) || segment.Text.Length > MAX_CAPTION_LENGTH || LanguageCatalogue.Find(segment.Lang) == null || segment.Seq < 1)
            {
                throw new HubException(BAD_CAPTION);
            }
            var room = await captionsRoom.CurrentAsync(deckId);
            if (room.State != CaptionsRunState.Live)
            {
                throw new HubException(CAPTIONS_NOT_LIVE);
            }
            // A partial and its final share a seq, and a phone resends a final it never saw the reply for: a segment at or below the
            // last final's seq, of either kind, is the phrase already delivered.
            if (segment.Seq <= room.LastFinalSeq)
            {
                return;
            }
            if (segment.Kind == CaptionKind.Final)
            {
                room = await captionsRoom.SetAsync(deckId, room with { LastFinalSeq = segment.Seq });
            }
            await captionPipeline.AcceptAsync(deckId, segment, room, CancellationToken.None);
        }
    }

    // Moves the deck's captions room and tells every guest and the owner's screens (L1, L2); returns the room's new state. A
    // client may not send Reconnecting or HandedOver, and PausedBy goes with Paused and nothing else. A phone that is not in
    // control is refused. The run (RunId, LastFinalSeq) is kept across Paused, Reconnecting and Live; going Live from Off starts a new one.
    public async Task<CaptionsState> SetCaptions(string deckId, CaptionsUpdate update)
    {
        await RequirePresentingAsync(deckId, phoneOnly: false);
        await using (await captionsGate.LockAsync(deckId))
        {
            await RequireSpeakerAsync(deckId);
            var pausedByOk = update.State == CaptionsRunState.Paused
                ? update.PausedBy is CaptionsPausedBy.Speaker or CaptionsPausedBy.LeftApp
                : update.PausedBy == null;
            if (update.State == CaptionsRunState.Reconnecting || !pausedByOk || update.Listening == null)
            {
                throw new HubException(BAD_CAPTION);
            }
            var before = await captionsRoom.CurrentAsync(deckId);
            var off = update.State == CaptionsRunState.Off;
            var room = await captionsRoom.SetAsync(deckId, new CaptionsRoomState(
                update.State,
                update.PausedBy,
                [.. update.Listening],
                update.KeepTranscript,
                before.State == CaptionsRunState.Off ? Guid.NewGuid() : before.RunId,
                off ? null : Context.ConnectionId,
                off ? null : Actor.PresenterId,
                off ? null : Actor.Name,
                before.State == CaptionsRunState.Off ? 0 : before.LastFinalSeq)
            {
                Version = before.Version,
            });
            sweep.Cancel(deckId);
            var state = room.ToEvent(deckId);
            await audienceEvents.PublishAsync(state);
            return state;
        }
    }

    // D41: the caller joined the deck as a phone on this connection (NOT_PRESENTING otherwise). It becomes the holder at once.
    // When the captions are on and another connection is the speaker, they pause as HandedOver under the new holder's name,
    // as a new run (the new phone counts its own seq); the new holder starts them again with SetCaptions.
    public async Task<ControlTaken> TakeControl(string deckId)
    {
        await RequirePresentingAsync(deckId, phoneOnly: true);
        await using (await captionsGate.LockAsync(deckId))
        {
            await RequirePresentingAsync(deckId, phoneOnly: true);
            var control = await presentations.TakeControlAsync(deckId, Context.ConnectionId, Actor.Name);
            var room = await captionsRoom.CurrentAsync(deckId);
            if (room.State != CaptionsRunState.Off && room.SpeakerConnectionId != Context.ConnectionId)
            {
                room = await captionsRoom.SetAsync(deckId, room with
                {
                    State = CaptionsRunState.Paused,
                    PausedBy = CaptionsPausedBy.HandedOver,
                    RunId = Guid.NewGuid(),
                    SpeakerConnectionId = Context.ConnectionId,
                    SpeakerUserId = Actor.PresenterId,
                    SpeakerName = control.Name,
                    SpeakerPodId = null,
                    ReconnectDeadlineMs = null,
                    LastFinalSeq = 0,
                });
                sweep.Cancel(deckId);
                await audienceEvents.PublishAsync(room.ToEvent(deckId));
            }
            return new ControlTaken(control, room.ToEvent(deckId));
        }
    }

    // NOT_PRESENTING unless the caller joined the deck as a phone (or a presenter, unless phoneOnly) on this connection. Run before
    // taking the gate, so a caller who never joined (the hub allows anonymous callers) can't make the gate allocate for a deck id, and
    // again inside it, where the answer can't change under the call.
    private async Task RequirePresentingAsync(string deckId, bool phoneOnly)
    {
        var role = await presentations.RoleOfAsync(deckId, Context.ConnectionId);
        if (role != PresentationRole.Phone && (phoneOnly || role != PresentationRole.Presenter))
        {
            throw new HubException(NOT_PRESENTING);
        }
    }

    // Under the deck's captions gate. NOT_PRESENTING unless the caller joined as a phone or presenter, then NOT_IN_CONTROL for a phone that is not the holder.
    private async Task RequireSpeakerAsync(string deckId)
    {
        var (role, canDrive) = await presentations.RoleAndControlAsync(deckId, Context.ConnectionId);
        if (role != PresentationRole.Phone && role != PresentationRole.Presenter)
        {
            throw new HubException(NOT_PRESENTING);
        }
        if (!canDrive)
        {
            throw new HubException(NOT_IN_CONTROL);
        }
    }

    // The speaker's connection left the deck's presentation: a room it was speaking for goes to Reconnecting, and the sweep
    // turns it off after ten minutes unless a speaker sets it again.
    // deckIds are the decks the connection held a presentation entry for (a call of its still in flight on one of them finishes
    // under the gate first) plus any room it speaks for; whether it is the speaker is read again under the gate.
    private async Task SpeakerLeftAsync(IEnumerable<string> deckIds)
    {
        foreach (var deckId in deckIds.Concat(captionsRoom.DecksSpokenBy(Context.ConnectionId)).Distinct(StringComparer.Ordinal))
        {
            await using (await captionsGate.LockAsync(deckId))
            {
                var room = await captionsRoom.CurrentAsync(deckId);
                if (room.SpeakerConnectionId != Context.ConnectionId || room.State is CaptionsRunState.Off or CaptionsRunState.Reconnecting)
                {
                    continue;
                }
                room = await captionsRoom.SetAsync(deckId, sweep.Reconnecting(room));
                sweep.Watch(deckId, room.RunId);
                await audienceEvents.PublishAsync(room.ToEvent(deckId));
            }
        }
    }

    // A guest or watcher who joins mid-talk gets the room as it is, then the last lines sent to its language group (C5; a null
    // group, the owner's watch, gets none). An off room sends nothing: the client reads that as off.
    // Read and sent under the deck's captions gate, so a newer change (published under the gate) can't reach the caller before this older snapshot.
    private async Task SendCaptionsCatchUpAsync(string deckId, string? group)
    {
        await using (await captionsGate.LockAsync(deckId))
        {
            await SendCaptionsCatchUpUnderGateAsync(deckId, group);
        }
    }

    // The same, for a caller that already holds the deck's captions gate.
    private async Task SendCaptionsCatchUpUnderGateAsync(string deckId, string? group)
    {
        var room = await captionsRoom.CurrentAsync(deckId);
        if (room.State != CaptionsRunState.Off)
        {
            await Clients.Caller.SendAsync(AUDIENCE_EVENT_METHOD, AudienceEventsRelay.Payload(room.ToEvent(deckId)));
            await SendRecentLinesAsync(deckId, group);
        }
    }

    // Under the deck's captions gate, with the room not Off.
    private async Task SendRecentLinesAsync(string deckId, string? group)
    {
        if (group is null)
        {
            return;
        }
        foreach (var line in await captionHistory.RecentAsync(deckId, group))
        {
            await Clients.Caller.SendAsync(AUDIENCE_EVENT_METHOD, AudienceEventsRelay.Payload(line));
        }
    }

    public async Task LeavePresentation(string deckId)
    {
        await presentations.LeaveAsync(Context.ConnectionId, deckId);
        await SpeakerLeftAsync([deckId]);
    }

    // The guests of a deck's session: audienceEnded, the tallies and the Q&A (J4). audienceState goes to the slide-state
    // group of each language instead (AudienceSlideGroups, SW-883 D11).
    public static string AudienceGroupName(string deckId) => $"audience:{deckId}";

    // The owner's view of the audience: joinedCount (J4).
    public static string AudienceWatchGroupName(string deckId) => $"audience-watch:{deckId}";

    // The guests who may see an open round's counts because they have answered it (V5): only WatchPoll adds to it.
    public static string PollResultsGroupName(string roundId) => $"poll-results:{roundId}";

    // A guest follows a deck by its join code. Needs the sw_guest cookie. A code that finds no session counts as a miss
    // toward the rate limit and is refused as NO_SESSION; a caller out of misses is refused before the lookup. The guest
    // joins the group and the roster in every phase (a lobby guest waits for the state that makes it live, and is counted
    // when it does). Returns the current state.
    public async Task<AudienceState> JoinAudience(string code)
    {
        var guestId = GuestCookie.IdOf(Context.GetHttpContext()) ?? throw new HubException(NO_GUEST);
        var caller = CallerKey.For(Context.GetHttpContext()?.Connection.RemoteIpAddress);
        // Everything that can refuse comes before anything changes: a refused call leaves no group, roster or count behind.
        var found = await sessions.FindAsync(limiter, caller, code, () => new HubException(TOO_MANY_ATTEMPTS))
            ?? throw new HubException(NO_SESSION);
        // In the primary language (SW-883 K5, D11): the guest's states come through the primary's slide-state group until
        // SetLanguage moves it.
        var primary = (await translations.ForDeckAsync(found.DeckId)).Primary;
        var slideGroup = AudienceSlideGroups.Name(found.DeckId, primary);
        // A deck with no state is refused before the guest joins a group or is sent anything, so a refused join never gets caption
        // history. This read is outside the captions gate: 200 joins would otherwise queue their state reads behind it.
        if (await relay.CurrentAsync(found.DeckId, null) == null)
        {
            throw new HubException(NO_SESSION);
        }
        // Only the groups and the catch-up are under the deck's captions gate, the gate a final is stored and published under, so a
        // caption reaches this guest once: in the history it reads, or live after it (never both, never neither).
        await using (await captionsGate.LockAsync(found.DeckId))
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, AudienceGroupName(found.DeckId));
            await Groups.AddToGroupAsync(Context.ConnectionId, slideGroup);
            await SendCaptionsCatchUpUnderGateAsync(found.DeckId, slideGroup);
        }
        // Read again now the guest is in the groups: a state published between the first read and the join would otherwise be
        // missed by this guest. A state that arrives after this read reaches it through the group.
        var state = await relay.CurrentAsync(found.DeckId, null);
        if (state == null)
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, AudienceGroupName(found.DeckId));
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, slideGroup);
            throw new HubException(NO_SESSION);
        }
        // Every phase goes on the roster (D22): a lobby guest is counted when the session opens. Only a live session's count
        // is told to the owner. The join takes this connection off any other deck it was on (a lookup by connection id; this
        // connection's hub calls run one at a time, so nothing moves it in between).
        var before = await roster.DeckOfAsync(Context.ConnectionId);
        var count = await roster.JoinAsync(found.DeckId, found.SessionId, guestId, Context.ConnectionId);
        // Recorded on the roster, and out of the group of the language it read in before when this connection joins again.
        await AudienceSlideGroups.PlaceAsync(roster, Groups, found.DeckId, Context.ConnectionId, primary);
        if (found.Phase == AudiencePhase.Live)
        {
            await audienceEvents.PublishAsync(new JoinedCount(found.DeckId, count));
            readingIn.Changed(found.DeckId);
        }
        // The deck it left reads one fewer; the pump publishes nothing for it unless it is live.
        if (before != null && before != found.DeckId)
        {
            readingIn.Changed(before);
        }
        // Restamped last, after the roster and the count, so the clock's now is the moment of sending.
        return AudienceCountdowns.Restamp(state, clock.GetUtcNow());
    }

    // The guest picked a language to read the slides in (SW-883 K5). The same checks as JoinAudience, in the same order,
    // then not_joined when this connection isn't on the code's deck's roster. Then the pick is kept, the connection moves to
    // its effective language's slide-state group (D11), and the state composed in the language is returned; any catalogue
    // language is a group (D21), with the primary's slides and the fallback note where the deck has none; a code that is not in
    // the catalogue gives the primary state, with no error.
    public async Task<AudienceState> SetLanguage(string code, string language)
    {
        _ = GuestCookie.IdOf(Context.GetHttpContext()) ?? throw new HubException(NO_GUEST);
        var caller = CallerKey.For(Context.GetHttpContext()?.Connection.RemoteIpAddress);
        var found = await sessions.FindAsync(limiter, caller, code, () => new HubException(TOO_MANY_ATTEMPTS))
            ?? throw new HubException(NO_SESSION);
        if (await roster.DeckOfAsync(Context.ConnectionId) != found.DeckId)
        {
            throw new HubException(NOT_JOINED);
        }
        await roster.ChooseAsync(Context.ConnectionId, language);
        var effective = AudienceSlideGroups.Effective(await translations.ForDeckAsync(found.DeckId), language);
        await placement.PlaceLeasedAsync(roster, Groups, found.DeckId, Context.ConnectionId, effective);
        await questionLanguages.ReaderLanguageAsync(found.DeckId, effective, Context.ConnectionAborted);
        readingIn.Changed(found.DeckId);
        await using (await captionsGate.LockAsync(found.DeckId))
        {
            if ((await captionsRoom.CurrentAsync(found.DeckId)).State != CaptionsRunState.Off)
            {
                await SendRecentLinesAsync(found.DeckId, AudienceSlideGroups.Name(found.DeckId, effective));
            }
        }
        return await relay.CurrentAsync(found.DeckId, language) ?? throw new HubException(NO_SESSION);
    }

    // The guest turned the voice on or off on this connection (C1). The same checks as SetLanguage, in the same order, and a
    // refusal stores nothing and marks nothing. Then the seat keeps the flag and the deck's Reading in counts are marked.
    public async Task SetListening(string code, bool listening)
    {
        _ = GuestCookie.IdOf(Context.GetHttpContext()) ?? throw new HubException(NO_GUEST);
        var caller = CallerKey.For(Context.GetHttpContext()?.Connection.RemoteIpAddress);
        var found = await sessions.FindAsync(limiter, caller, code, () => new HubException(TOO_MANY_ATTEMPTS))
            ?? throw new HubException(NO_SESSION);
        if (await roster.DeckOfAsync(Context.ConnectionId) != found.DeckId)
        {
            throw new HubException(NOT_JOINED);
        }
        await roster.ListenAsync(Context.ConnectionId, listening);
        readingIn.Changed(found.DeckId);
    }

    // Stops the code's events and takes the connection off the roster. The roster leave happens even when the code no longer
    // resolves; only the group removal needs a known code.
    public async Task LeaveAudience(string code)
    {
        // The slide-state group it is in (SW-883 D11), read from the roster before the leave forgets it.
        var onDeck = await roster.DeckOfAsync(Context.ConnectionId);
        var placed = onDeck is null ? null : (await roster.SeatsAsync(onDeck)).FirstOrDefault(seat => seat.ConnectionId == Context.ConnectionId)?.Placed;
        // Off the roster first: a code that no longer resolves (its deck was deleted) must not leave the connection counted.
        await LeaveRosterAsync();
        var found = await sessions.FindAsync(code);
        if (found == null)
        {
            return;
        }
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, AudienceGroupName(found.DeckId));
        // Out of every slide-state group of the deck: the roster knows the language only for the deck this connection joined
        // last, and a connection that joined another deck since is still in this one's group.
        var settings = await translations.ForDeckAsync(found.DeckId);
        var languages = settings.Languages.Append(settings.Primary);
        if (onDeck == found.DeckId && placed is not null)
        {
            languages = languages.Append(placed);
        }
        foreach (var language in languages.Distinct(StringComparer.Ordinal))
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, AudienceSlideGroups.Name(found.DeckId, language));
        }
    }

    // Only the deck's owner, signed in as a person, may watch the joined count: anyone else gets the deck-not-found
    // refusal, before anything changes.
    public async Task WatchAudience(string deckId)
    {
        if (!await access.CanPresentAsync(deckId, Actor))
        {
            throw new HubException(DECK_NOT_FOUND);
        }
        await Groups.AddToGroupAsync(Context.ConnectionId, AudienceWatchGroupName(deckId));
        await SendCaptionsCatchUpAsync(deckId, null);
    }

    // Joins poll-results:{roundId} for the round IPollAnswers says this guest may watch (an "afterAnswer" poll it has
    // answered in the open round). Needs the sw_guest cookie. Anything else is refused with NOT_ANSWERED before any group
    // changes. Not rate limited: an unknown code and a known one without an answer get the same refusal.
    public async Task WatchPoll(string code)
    {
        var guestId = GuestCookie.IdOf(Context.GetHttpContext()) ?? throw new HubException(NO_GUEST);
        var roundId = await pollAnswers.CanWatchAsync(code, guestId) ?? throw new HubException(NOT_ANSWERED);
        await Groups.AddToGroupAsync(Context.ConnectionId, PollResultsGroupName(roundId));
    }

    // The joined count is told only for a live leave; Reading in is marked for any deck the connection was on, and the pump
    // publishes nothing for a deck that is not live.
    private async Task LeaveRosterAsync()
    {
        var onDeck = await roster.DeckOfAsync(Context.ConnectionId);
        var left = await roster.LeaveAsync(Context.ConnectionId);
        if (left != null)
        {
            await audienceEvents.PublishAsync(new JoinedCount(left.DeckId, left.Count));
        }
        if ((left?.DeckId ?? onDeck) is { } deckId)
        {
            readingIn.Changed(deckId);
        }
    }

    public override async Task OnConnectedAsync()
    {
        if (DeviceSessionOf(Context.User) is { } sessionId)
        {
            // Registers, then re-reads the session, and aborts this connection when it ended after authentication.
            await deviceConnections.AddAsync(sessionId, Context);
        }
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (DeviceSessionOf(Context.User) is { } sessionId)
        {
            deviceConnections.Remove(sessionId, Context.ConnectionId);
        }
        IReadOnlyList<string> left = [];
        try
        {
            left = await presentations.LeaveAllAsync(Context.ConnectionId);
        }
        finally
        {
            try
            {
                await SpeakerLeftAsync(left);
            }
            finally
            {
                await LeaveRosterAsync();
            }
        }
        await base.OnDisconnectedAsync(exception);
    }

    private static Guid? DeviceSessionOf(ClaimsPrincipal? user)
        => Guid.TryParse(user?.FindFirstValue(SlideWorksClaims.DEVICE_SESSION_ID), out var id) ? id : null;
}
