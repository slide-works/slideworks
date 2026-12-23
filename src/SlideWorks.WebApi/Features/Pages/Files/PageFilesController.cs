using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Files;

// The app's page files: an upload that no page holds yet, and a file's bytes. The body of an upload is the file itself,
// counted by the service against its own limit.
[Route("api/page-files")]
[PageErrors]
public class PageFilesController(IPageFiles files, ICurrentActor actor) : ApiControllerBase
{
    [HttpPost]
    [RawBody]
    [OwnsBodyLimit]
    [ProducesResponseType<PageFileView>(StatusCodes.Status201Created)]
    [ProducesResponseType<PageErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<ObjectResult> Upload([FromQuery] string? name)
        => StatusCode(StatusCodes.Status201Created, await files.UploadAsync(actor, name, Request.Body, HttpContext.RequestAborted));

    [HttpGet("{id}/content")]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK, "application/octet-stream", "text/plain")]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<PageFileResult> GetContent(string id) => new(await files.OpenAsync(actor, id, HttpContext.RequestAborted));
}
