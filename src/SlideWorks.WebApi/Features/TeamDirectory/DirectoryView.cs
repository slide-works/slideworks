namespace SlideWorks.WebApi.Features.TeamDirectory;

// The directory as people who share see it. LastRead is pre-worded, such as "20 minutes ago", and null before the first
// good sync. Stale says the newest finished sync didn't work, so the teams are from the last one that did.
public sealed record DirectoryView(string Name, string? LastRead, bool Stale);
