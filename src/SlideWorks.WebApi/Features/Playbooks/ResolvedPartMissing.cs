namespace SlideWorks.WebApi.Features.Playbooks;

// Why a page part is missing for the reader ("private" or "deleted") and since when, pre-formatted such as "16 Dec 2026".
public sealed record ResolvedPartMissing(string Why, string? Since);
