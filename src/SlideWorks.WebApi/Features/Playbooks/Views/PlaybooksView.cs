namespace SlideWorks.WebApi.Features.Playbooks.Views;

// GET /api/playbooks (src/contracts/screens/playbooks.json): the caller's own playbooks, other people's Public ones, the
// one-time notice (null when there is none) and those shared with the caller.
public sealed record PlaybooksView(IReadOnlyList<PlaybookRowView> Mine, IReadOnlyList<PlaybookRowView> Public, PlaybookNoticeView? Notice,
    IReadOnlyList<PlaybookRowView> SharedWithMe);
