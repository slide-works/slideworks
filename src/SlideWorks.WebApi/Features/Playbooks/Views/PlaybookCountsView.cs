namespace SlideWorks.WebApi.Features.Playbooks.Views;

// GET /api/playbooks/counts: how many the caller can see of each.
public sealed record PlaybookCountsView(int Playbooks, int Pages);
