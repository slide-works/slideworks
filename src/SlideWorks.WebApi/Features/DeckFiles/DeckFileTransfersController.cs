using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.DeckFiles;

// The addresses upload_deck_file and list_deck_files hand out. Anonymous, because the token in the path is the credential: an
// agent PUTs and GETs them with no cookie.
[Route("api/deck-files")]
[DeckFileErrors]
[AllowAnonymous]
public class DeckFileTransfersController(IDeckFileLinks links) : ApiControllerBase
{
    [HttpPut("uploads/{token}")]
    [RawBody]
    [OwnsBodyLimit]
    // The store counts the bytes against DeckFileLimits and answers with a sentence; a second limit would answer with none.
#pragma warning disable S5693
    [DisableRequestSizeLimit]
#pragma warning restore S5693
    [ProducesResponseType<DeckFileUploaded>(StatusCodes.Status200OK)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status413PayloadTooLarge)]
    public Task<DeckFileUploaded> Upload(string token) => links.CompleteUploadAsync(token, Request.Body, Request.ContentLength, HttpContext.RequestAborted);

    [HttpGet("downloads/{token}")]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK, "application/octet-stream", "text/plain")]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<PageFileResult> Download(string token)
    {
        var content = await links.OpenDownloadAsync(token, HttpContext.RequestAborted);
        return new PageFileResult(content.Name, content.ContentType, content.Content);
    }
}
