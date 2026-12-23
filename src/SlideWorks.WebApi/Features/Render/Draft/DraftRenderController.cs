using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The draft page's one call (C3), anonymous: the Draft token in the X-Render-Token header is the credential.
[Route("api/render/draft")]
[AllowAnonymous]
public class DraftRenderController(DraftRenders drafts) : ApiControllerBase
{
    [HttpPost]
    [RequestBodyLimit(DraftRenders.MAX_BYTES)]
    [ProducesResponseType<DraftResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status413PayloadTooLarge)]
    public Task<DraftResult> Draw(DraftRequest request, [FromHeader(Name = RenderController.TOKEN_HEADER)] string? token, CancellationToken ct)
        => drafts.DrawAsync(request, token, ct);
}
