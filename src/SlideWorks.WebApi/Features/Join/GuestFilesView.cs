namespace SlideWorks.WebApi.Features.Join;

// GET /api/join/{code}/files. Until is the last day to download, as a month and day in the page's language, once the
// session has ended; null while it is open and when there are no files.
public sealed record GuestFilesView(IReadOnlyList<GuestFile> Files, string? Until);
