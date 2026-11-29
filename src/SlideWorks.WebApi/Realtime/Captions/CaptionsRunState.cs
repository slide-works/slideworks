namespace SlideWorks.WebApi.Realtime.Captions;

// Where a deck's captions are (L1). Reconnecting is set by the server only: a client that sends it is refused.
public enum CaptionsRunState
{
    Live,
    Paused,
    Reconnecting,
    Off,
}
