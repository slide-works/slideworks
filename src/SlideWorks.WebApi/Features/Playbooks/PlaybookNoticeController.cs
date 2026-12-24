using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// Dismisses the one-time notice about the old sharing levels (SW-1430 D16).
[Route("api/playbooks")]
[PlaybookErrors]
public class PlaybookNoticeController(IPlaybookVisibility visibility, ICurrentActor actor) : ApiControllerBase
{
    [HttpPost("notice/dismiss")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<NoContentResult> DismissNotice() => NoContentAfter(visibility.DismissNoticeAsync(actor));
}
