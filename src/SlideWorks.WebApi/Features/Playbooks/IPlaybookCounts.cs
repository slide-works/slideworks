using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// How many playbooks and pages the actor can see, for the two tabs.
public interface IPlaybookCounts
{
    Task<PlaybookCountsView> CountsAsync(ICurrentActor actor);
}
