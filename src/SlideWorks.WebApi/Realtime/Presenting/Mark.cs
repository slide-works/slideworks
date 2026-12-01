namespace SlideWorks.WebApi.Realtime.Presenting;

// An instant in a stored presentation, written with both clocks. On the pod that wrote it (PodId) the duration since it is the
// monotonic one (Timestamp), so a wall-clock step on that pod neither adds nor removes time. Any other pod falls back to the wall
// clock (UtcMs): a monotonic timestamp is not comparable across processes, so cross-pod skew and steps are accepted there.
internal sealed record Mark(long UtcMs, string PodId, long Timestamp);
