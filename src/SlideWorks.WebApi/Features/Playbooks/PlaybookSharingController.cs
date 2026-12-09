using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// Who may use a playbook: the owner's sharing dialog, the playbook's page at /pb/{id}, and "Add to my playbooks". The page
// needs a signed-in caller (D26); IPlaybookSharing decides, and a playbook the caller may not see is 404. A bad level or
// too many viewers is 400 with the generic ErrorResponse, as for templates.
[Route("api/playbooks/{id}")]
[PlaybookErrors]
public class PlaybookSharingController(IPlaybookSharing sharing, ICurrentActor actor) : ApiControllerBase
{
    [HttpGet("sharing")]
    [ProducesResponseType<PlaybookSharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PlaybookSharingView> Get(string id) => sharing.GetAsync(actor, id);

    [HttpPut("sharing")]
    [SharingBodyErrors]
    [ProducesResponseType<PlaybookSharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PlaybookSharingView> Put(string id, PlaybookSharingUpdate update) => sharing.SetAsync(actor, id, update);

    [HttpGet("public")]
    [ProducesResponseType<PlaybookPublicView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PlaybookPublicView> Public(string id) => sharing.PublicAsync(actor, id);

    [HttpPost("use")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Use(string id) => NoContentAfter(sharing.UseAsync(actor, id));
}
