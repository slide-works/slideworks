namespace SlideWorks.WebApi.Features.Playbooks;

// Why a page part is missing for the reader ("private", "deleted" or "notShared") and since when, pre-formatted such as
// "16 Dec 2026"; a "notShared" one has no date.
public sealed record ResolvedPartMissing(string Why, string? Since);
