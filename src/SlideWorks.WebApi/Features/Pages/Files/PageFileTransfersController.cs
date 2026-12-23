using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.Pages.Files;

// The addresses a started upload or download hands out. Anonymous, because the token in the path is the credential: an agent
// PUTs and GETs them with no cookie.
[Route("api/page-files")]
[PageErrors]
[AllowAnonymous]
public class PageFileTransfersController(IPageFiles files) : ApiControllerBase
{
    [HttpPut("uploads/{token}")]
    [RawBody]
    [OwnsBodyLimit]
    [ProducesResponseType<PageFileView>(StatusCodes.Status200OK)]
    [ProducesResponseType<PageErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PageFileView> Upload(string token) => files.CompleteUploadAsync(token, Request.Body, HttpContext.RequestAborted);

    [HttpGet("downloads/{token}")]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK, "application/octet-stream", "text/plain")]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<PageFileResult> Download(string token) => new(await files.OpenDownloadAsync(token, HttpContext.RequestAborted));
}
