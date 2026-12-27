using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

[Route("api/playbooks/counts")]
public class PlaybookCountsController(IPlaybookCounts counts, ICurrentActor actor) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<PlaybookCountsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<PlaybookCountsView> Get() => counts.CountsAsync(actor);
}
