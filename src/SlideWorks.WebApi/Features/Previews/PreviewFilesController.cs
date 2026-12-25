using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Features.Previews.Store;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.Previews;

// Where an agent sends a preview's image files. Anonymous, because the token in the path is the credential, as for
// /api/uploads. The name is a catch-all, so one with a folder is told so rather than not found.
[Route("api/previews")]
public class PreviewFilesController(IPreviewUploads uploads) : ApiControllerBase
{
    [HttpPut("{id}/files/{token}/{**name}")]
    [AllowAnonymous]
    [RawBody]
    [OwnsBodyLimit]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status413PayloadTooLarge)]
    public Task<NoContentResult> Put(string id, string token, string? name)
        => NoContentAfter(uploads.PutAsync(id, token, name ?? "", Request.Body, Request.ContentLength, HttpContext.RequestAborted));
}
