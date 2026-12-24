using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Playbooks.Data;

namespace SlideWorks.WebApi.Features.Pages.Sharing;

// What a change to who can see a page does to playbooks, worked out before anything is written.
public sealed record PageLevelPlan(int OthersLosing, IReadOnlyList<PlaybookRecord> MadePrivate, bool NeedsConfirm)
{
    public IReadOnlyList<PagePlaybookName> Names => [.. MadePrivate.Select(p => new PagePlaybookName(p.Id, p.Name))];
}
