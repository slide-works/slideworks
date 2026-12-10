namespace SlideWorks.WebApi.Tests.Support;

// One declared input of a seeded playbook (C1's input item).
public sealed record PlaybookSeedInput(string Name, string Description, bool Required = true, string Example = "");
