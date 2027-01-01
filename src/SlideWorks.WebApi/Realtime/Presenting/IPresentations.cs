using SlideWorks.WebApi.Features.Presenting.Views;

namespace SlideWorks.WebApi.Realtime.Presenting;

// The presentations registry (P2, P4, P7, P10): in memory, one singleton, single process (D9), like IDeckEvents. DeckHub
// checks access and delegates here with the caller's connection id; the registry owns the present:{deckId} groups and
// sends "presentationState" through IHubContext<DeckHub>. A refused call has no side effects. Control (D41): one phone holds
// it; JoinAsync gives it to a phone when nobody holds it or the phone's clientId already does, and it is free again when the
// holder's entry leaves. Every change is sent as "presentationControl".
public interface IPresentations
{
    // P2 JoinPresentation. The caller has passed IDeckAccess.CanPresentAsync. Creates the state from resume when the deck
    // has none, replaces an entry with the same clientId, adds the connection to the group and broadcasts.
    Task<PresentationJoined> JoinAsync(
        string connectionId,
        string deckId,
        string clientId,
        PresentationRole role,
        string label,
        string timeZone,
        PresentationResume? resume,
        string? name = null);

    // P2 UpdatePresentation. HubException(DeckHub.NOT_IN_CONTROL) for a phone that does not hold control (D41).
    // HubException(DeckHub.NOT_PRESENTING) unless this connection joined the deck's presentation.
    Task<PresentationState> UpdateAsync(string connectionId, string deckId, PresentationUpdate update);

    // P2 SetTimer. HubException(DeckHub.NOT_PRESENTING) unless this connection joined the deck's presentation.
    Task<PresentationState> SetTimerAsync(string connectionId, string deckId, TimerCommand command);

    // SW-614 C4 SetCountdown, refused as UpdateAsync is: NOT_PRESENTING unless this connection joined, NOT_IN_CONTROL for a
    // phone that does not hold control.
    Task<PresentationState> SetCountdownAsync(string connectionId, string deckId, CountdownRequest request);

    // SW-623 C4 SetWheel, refused as SetCountdown is. A key that isn't the slide on screen, or a command that changes
    // nothing, returns the state as it is.
    Task<PresentationState> SetWheelAsync(string connectionId, string deckId, WheelRequest request);

    // SW-614 C7 ReportCountdownSound: whether this window's browser blocks the chime. NOT_PRESENTING unless this
    // connection joined; a phone needs no control.
    Task<PresentationState> ReportCountdownSoundAsync(string connectionId, string deckId, bool blocked);

    // P2 LeavePresentation: removes the entry this connection holds, if it still holds it.
    Task LeaveAsync(string connectionId, string deckId);

    // A closed connection leaves every presentation (DeckHub.OnDisconnectedAsync). Returns the decks it held an entry for.
    Task<IReadOnlyList<string>> LeaveAllAsync(string connectionId);

    // L1: the role this connection joined the deck's presentation with, or null when it has not joined. No side effects.
    Task<PresentationRole?> RoleOfAsync(string deckId, string connectionId);

    // D41: the phone that holds control of the deck's presentation; ClientId and Name are null when nobody does.
    Task<PresentationControl> ControlAsync(string deckId);

    // D41: the role this connection joined with and whether it may drive (false for a phone that does not hold control; presenter
    // and audience windows are never subject to it), read together under one registry lock so a replacement can't fall between them.
    Task<RoleAndControl> RoleAndControlAsync(string deckId, string connectionId);

    // D41: makes the phone behind this connection the holder at once and sends presentationControl to the group when the
    // holder changed. HubException(DeckHub.NOT_PRESENTING) unless the connection joined as a phone. name is the holder's
    // display name.
    Task<PresentationControl> TakeControlAsync(string deckId, string connectionId, string? name);

    // P4: the decks with at least one presenter or audience connection that presentable keeps (IDeckAccess.PresentableAsync
    // for the caller: the owner, or a person with write), newest first. It is asked once, for all of them.
    Task<LivePresentationsView> ListLiveAsync(Func<IReadOnlyCollection<string>, Task<IReadOnlySet<string>>> presentable);

    // P7: the deck's talk length changed; sends a new state when the deck has one.
    Task TalkLengthChangedAsync(string deckId, int? minutes);

    // P10: the deck's current state, or null when there is none. No side effects; never revives a dropped state.
    Task<PresentationState?> GetAsync(string deckId);

    // P10: the existing state, or a new epoch at slide 1, step 0, timer notStarted, with no connections. Idempotent. No
    // access check: the caller checks IDeckAccess.CanPresentAsync first.
    Task<PresentationState> StartAsync(string deckId);

    // Go live, before the session exists: a presentation that is on a quiz slide goes to that slide's step 0, as any other
    // change does. Otherwise, and for a deck without a presentation, it does nothing.
    Task ToQuizStartAsync(string deckId);

    // Go live, only for the call that opens the live session: timers used before it count as new again, except the one on
    // screen, and a countdown that is not that slide's and has no time to count ends (SW-614 C4). A change goes out as any
    // other does. Otherwise, and for a deck without a presentation, it does nothing.
    Task ToLiveCountdownAsync(string deckId);

    // Go live, only for the call that opens the live session, right after ToLiveCountdownAsync: every wheel is forgotten
    // (SW-623 C4).
    Task ToLiveWheelsAsync(string deckId);

    // Play again (C7), after the new run is committed: a presentation that is still on this slide and on one of these steps,
    // the winners', goes to the slide's step 0, as any other change does. Otherwise, and for a deck without a presentation,
    // it does nothing. A move to one of those steps that comes within Presentations.SAME_ENTRY after is taken as sent
    // before this one (Live.Move).
    Task ToRestartedQuizAsync(string deckId, int slide, IReadOnlyList<int> winners);
}
