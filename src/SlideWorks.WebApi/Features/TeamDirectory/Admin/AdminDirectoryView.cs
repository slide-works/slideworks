namespace SlideWorks.WebApi.Features.TeamDirectory.Admin;

// GET /api/admin/directory (C5, admin-directory.json). State is off, waiting, running, ok or failed. Name is null when
// off; NextSync is null without a sync command; Problem is why the newest finished run didn't sync.
public sealed record AdminDirectoryView(
    string State,
    string? Name,
    int Teams,
    int People,
    string? LastSynced,
    string? NextSync,
    string? Problem,
    IReadOnlyList<AdminDirectoryRun> Runs);
