namespace SlideWorks.UnitTest.DirectorySync;

public sealed record SyncOutcome(int ExitCode, string Output, string Errors);
