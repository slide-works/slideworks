namespace SlideWorks.WebApi.Realtime.Captions;

// Where each deck's captions are (L9): in memory, per process, like the presentations registry. A deck with no entry is Off.
public interface ICaptionsRoom
{
    // Raised after every Set, with the deck and the state stored (Off for a dropped entry). It fires on the caller's thread
    // under CaptionsDeckGate, so a handler must not block or take the gate; a throwing handler is logged and skipped.
    event Action<string, CaptionsRoomState> Changed;

    CaptionsRoomState Current(string deckId);

    // Stores the state and returns it. An Off state drops the deck's entry.
    CaptionsRoomState Set(string deckId, CaptionsRoomState state);

    // The decks whose room has this connection as its speaker.
    IReadOnlyList<string> DecksSpokenBy(string connectionId);
}
