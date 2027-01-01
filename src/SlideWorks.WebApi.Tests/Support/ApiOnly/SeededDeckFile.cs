namespace SlideWorks.WebApi.Tests.Support;

// VersionIds is in Number order: VersionIds[0] is version 1.
public sealed record SeededDeckFile(string Id, IReadOnlyList<Guid> VersionIds);
