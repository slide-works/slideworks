namespace SlideWorks.WebApi.Features.TeamDirectory.Admin;

// One finished run, worded by the server.
public sealed record AdminDirectoryRun(string At, string Result, string Teams, string People, string? Message);
