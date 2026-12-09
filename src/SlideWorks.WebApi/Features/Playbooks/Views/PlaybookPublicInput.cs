namespace SlideWorks.WebApi.Features.Playbooks.Views;

// An input as the playbook's page lists it.
public sealed record PlaybookPublicInput(string Name, bool Required);
