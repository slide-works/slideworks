namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// The body of POST /SyncRuns (C5) as it arrives. Everything is nullable so that what is left out can be refused.
public sealed record SyncRunReport(
    Guid? Id,
    string? Result,
    int? GroupsAdded,
    int? GroupsRenamed,
    int? GroupsDeleted,
    int? MembersAdded,
    int? MembersRemoved,
    string? Message);
