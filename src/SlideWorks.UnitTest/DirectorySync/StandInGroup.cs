namespace SlideWorks.UnitTest.DirectorySync;

public sealed record StandInGroup(string Id, string ExternalId, string Name, IReadOnlyList<string> Members);
