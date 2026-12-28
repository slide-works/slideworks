using SlideWorks.Core.Polls.Quick;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// One quick poll of the last talk, on the deck page's card, and the answer to Save (C9). AskedOn and SavedSlide are slide
// numbers; Summary is the last kept round's, worded by the server.
public sealed record QuickPollItem(
    string Id,
    QuickPreset Preset,
    string Question,
    int AskedOn,
    int Answered,
    string Summary,
    QuickSaved Saved,
    int? SavedSlide);
