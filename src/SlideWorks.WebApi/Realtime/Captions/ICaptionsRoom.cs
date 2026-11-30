namespace SlideWorks.WebApi.Realtime.Captions;

// Where each deck's captions are (L9): in ILiveStore under captions:<deck id>, with the deck listed in captions:decks, so a
// room is the same on every pod. A deck with no entry is Off. Callers hold the deck's gate (ICaptionsDeckGate) from the
// CurrentAsync that read the state to the SetAsync that changes it.
public interface ICaptionsRoom
{
    // The state stored, with the version it was read at (Off at version 0 for a deck with no entry).
    Task<CaptionsRoomState> CurrentAsync(string deckId);

    // Stores the state and returns it with its new version. A state read by CurrentAsync is written only if the stored version
    // is still the one it carries (LiveUnavailableException otherwise, C5). An Off state stores a short-lived Off tombstone and drops the deck's listing. Every call
    // sends CaptionsRoomChanged to every pod, this one included, before it returns.
    Task<CaptionsRoomState> SetAsync(string deckId, CaptionsRoomState state);

    // The decks whose room has one of this pod's connections as its speaker (an index of this pod only).
    IReadOnlyList<string> DecksSpokenBy(string connectionId);

    // Every deck listed as having a room, on any pod.
    Task<IReadOnlyList<string>> DecksAsync();
}
