using SlideWorks.WebApi.Features.QuickPolls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// What a quick poll adds to its word cloud or short text's view and events (C11). Question is "" when none was typed.
public sealed record QuickOpen(QuickControl Quick, string Question);
