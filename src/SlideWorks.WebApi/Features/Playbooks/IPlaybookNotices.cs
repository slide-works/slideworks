using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// The one-time notice about the old sharing levels (SW-1430 D16). Every method is async.
public interface IPlaybookNotices
{
    // The actor's undismissed notice, or null.
    Task<PlaybookNoticeView?> NoticeAsync(ICurrentActor actor);

    // Stamps DismissedAt on the actor's notice rows.
    Task DismissNoticeAsync(ICurrentActor actor);
}
