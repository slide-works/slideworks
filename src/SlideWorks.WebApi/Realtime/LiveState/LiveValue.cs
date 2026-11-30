namespace SlideWorks.WebApi.Realtime.LiveState;

// A stored value and the version it was written at. Versions start at 1 and rise on every write of the key; 0 means absent.
public sealed record LiveValue<T>(T Value, long Version);
