namespace SlideWorks.WebApi.Realtime.Captions;

// Why captions are paused (L1, D16, D40). HandedOver ("handedOver" on the wire) is set by the server only, when another
// phone takes control: a client that sends it is refused.
public enum CaptionsPausedBy
{
    Speaker,
    LeftApp,
    HandedOver,
}
