namespace SlideWorks.WebApi.Features.Playbooks.Views;

// GET /api/playbooks (src/contracts/screens/playbooks.json): the caller's own playbooks and those shared with them.
public sealed record PlaybooksView(IReadOnlyList<PlaybookRowView> Mine, IReadOnlyList<PlaybookRowView> Shared);
