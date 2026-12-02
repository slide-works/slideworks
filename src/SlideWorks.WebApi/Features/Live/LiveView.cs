using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Live;

// The deck's live state for its owner (live.json, J2). SessionId is the open session's id and null when the deck is not live.
// JoinedCount is how many guests are connected now, JoinBar whether the deck's join bar is on, and Captions whether its big
// screen shows the heard words. ReadingIn is the guests connected now by the language they read (SW-886 K11), null while
// translations are off or the deck is not live.
public sealed record LiveView(
    string? SessionId,
    string Code,
    string CodeLabel,
    string JoinUrl,
    string HostLabel,
    bool Live,
    int JoinedCount,
    bool JoinBar,
    bool Captions,
    IReadOnlyList<ReadingInCount>? ReadingIn);
