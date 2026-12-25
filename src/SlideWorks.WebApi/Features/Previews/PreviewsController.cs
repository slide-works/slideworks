using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Previews;

// The preview page's data, for the person who made the preview. Anyone else gets 404 "Preview not found".
[Route("api/previews")]
public class PreviewsController(IPreviews previews, ICurrentActor actor) : ApiControllerBase
{
    [HttpGet("{id}")]
    [ProducesResponseType<PreviewView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PreviewView> Get(string id, CancellationToken ct) => previews.ReadAsync(actor, id, ct);

    [HttpGet("{id}/slides/{number:int}/picture")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<PreviewPictureResult> Picture(string id, int number, CancellationToken ct)
        => new(await previews.PictureAsync(actor, id, number, ct));
}
