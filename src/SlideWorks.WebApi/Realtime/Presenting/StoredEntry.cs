namespace SlideWorks.WebApi.Realtime.Presenting;

// One connection's entry in a stored presentation (P1). Order is its join order; PodId is the pod that holds the connection,
// so a read can drop the entries of a pod that stopped beating.
internal sealed record StoredEntry(string ConnectionId, string ClientId, PresentationRole Role, string Label, long Order, string PodId);
