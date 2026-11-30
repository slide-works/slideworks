namespace SlideWorks.WebApi.Realtime;

// The pod signal that tells every pod a device session ended (D16): each aborts its own connections of that session.
public sealed record DeviceSessionEnded(string SessionId);
