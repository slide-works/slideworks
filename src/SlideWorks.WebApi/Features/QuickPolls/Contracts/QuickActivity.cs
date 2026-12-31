using SlideWorks.Core.Polls.Quick;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// What a phone is told of a quick poll (C4): PollActivity.Quick. With Typed false, a phone shows its own language's words
// for the preset's texts, by position.
public sealed record QuickActivity(QuickPreset Preset, bool Typed);
