namespace SlideWorks.WebApi.Realtime.Captions;

// The IPodSignals signal sent after every change to a deck's captions room (D16): a pod's pipeline and speaker index read the
// room again. It carries the deck only, never the state, so a late signal cannot bring back an older one.
public sealed record CaptionsRoomChanged(string DeckId);
