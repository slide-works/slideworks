using SlideWorks.Core.Wheels;

namespace SlideWorks.WebApi.Realtime.Presenting;

// One wheel of a presentation as StoredPresentation keeps it (SW-623 C2). SpunAt is when the last spin was made (see
// Mark), and null for a wheel that was never spun.
internal sealed record StoredWheel(Guid SlideId, string Key, WheelState State, Mark? SpunAt);
