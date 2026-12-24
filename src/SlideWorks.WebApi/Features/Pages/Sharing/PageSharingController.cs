using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.Pages.Sharing;

// The page's sharing dialog (item-sharing.json), the owner's only.
[Route("api/pages/{id}/sharing")]
[PageErrors]
public class PageSharingController(PageSharingService sharing) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<ItemSharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<PageErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<ItemSharingView> Get(string id) => sharing.GetAsync(id);

    [HttpPut]
    [PageSharingBodyErrors]
    [RequestBodyLimit(SharingController.MAX_BODY_BYTES)]
    [ProducesResponseType<ItemSharingResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<ItemSharingResult> Put(string id, ItemSharingUpdate update) => sharing.UpdateAsync(id, update);
}
