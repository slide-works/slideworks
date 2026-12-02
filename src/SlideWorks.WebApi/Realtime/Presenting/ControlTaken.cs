using SlideWorks.WebApi.Realtime.Captions;

namespace SlideWorks.WebApi.Realtime.Presenting;

// TakeControl's result (D41): who holds control, and the captions room after the take.
public sealed record ControlTaken(PresentationControl Control, CaptionsState Captions);
