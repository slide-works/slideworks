namespace SlideWorks.WebApi.Realtime.Captions;

// A segment the hub handed over, with the room it was sent into and when it arrived.
internal sealed record PendingCaption(CaptionSegment Segment, CaptionsRoomState Room, DateTimeOffset ReceivedAt);
