namespace SlideWorks.WebApi.Features.Pages.Files;

// A page's live files at a glance: how many, and when the newest was added. Latest is null for a page with none.
public sealed record PageFileCount(int Count, DateTimeOffset? Latest);
