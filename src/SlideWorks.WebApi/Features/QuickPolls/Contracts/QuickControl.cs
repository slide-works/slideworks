using SlideWorks.Core.Polls.Quick;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// What a presenter's view says of a quick poll (C3): PollControlView.Quick. Id is the quick poll's, as a hyphenated string.
// Dismissed is for good: a client drops any view that carries a dismissed id.
public sealed record QuickControl(string Id, QuickPreset Preset, bool Typed, bool Small, bool Dismissed, QuickSaved Saved);
