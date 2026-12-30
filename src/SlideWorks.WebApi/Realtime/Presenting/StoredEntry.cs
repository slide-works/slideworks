namespace SlideWorks.WebApi.Realtime.Presenting;

// One connection's entry in a stored presentation (P1). Order is its join order; PodId is the pod that holds the connection,
// so a read can drop the entries of a pod that stopped beating.
// SoundBlocked is what this window said of its chime (SW-614 C7), null while it has said nothing.
internal sealed record StoredEntry(string ConnectionId, string ClientId, PresentationRole Role, string Label, long Order, string PodId, bool? SoundBlocked = null);
