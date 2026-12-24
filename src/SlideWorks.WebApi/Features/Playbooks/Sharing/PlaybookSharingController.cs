using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.Playbooks.Sharing;

// The playbook's share dialog (C8, src/contracts/screens/item-sharing.json).
[Route("api/playbooks/{id}/sharing")]
[PlaybookErrors]
public class PlaybookSharingController(PlaybookSharingService sharing) : ApiControllerBase
{
    // A level and up to 50 people and teams: far less than this.
    public const int MAX_BODY_BYTES = 64 * 1024;

    [HttpGet]
    [ProducesResponseType<ItemSharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<PlaybookErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<ItemSharingView> Get(string id) => sharing.GetAsync(id);

    [HttpPut]
    [PlaybookSharingBodyErrors]
    [RequestBodyLimit(MAX_BODY_BYTES)]
    [ProducesResponseType<ItemSharingResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<PlaybookErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<ItemSharingResult> Put(string id, ItemSharingUpdate update) => sharing.UpdateAsync(id, update);
}
