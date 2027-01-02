using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.DeckFiles.Room;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.DeckFiles;

// A deck's files for the people who edit it. The body of an upload is the file itself.
[Route("api/decks/{id}/files")]
[DeckFileErrors]
public class DeckFilesController(IDeckFiles files, IHandOuts handOuts, ICurrentActor actor) : ApiControllerBase
{
    [HttpPost]
    [RawBody]
    [OwnsBodyLimit]
    // The store counts the bytes against DeckFileLimits and answers with a sentence; a second limit would answer with none.
#pragma warning disable S5693
    [DisableRequestSizeLimit]
#pragma warning restore S5693
    [ProducesResponseType<DeckFileView>(StatusCodes.Status201Created)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status413PayloadTooLarge)]
    public async Task<ObjectResult> Add(string id, [FromQuery] string? name, [FromQuery] Guid? slide, [FromQuery] bool keepBoth = false)
        => StatusCode(StatusCodes.Status201Created, await files.AddAsync(id, name, slide, keepBoth, Request.Body, Request.ContentLength, actor, null, HttpContext.RequestAborted));

    [HttpGet("{file}")]
    [ProducesResponseType<DeckFileDetail>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFileDetail> Get(string id, string file) => files.GetAsync(id, file, actor, HttpContext.RequestAborted);

    [HttpPut("{file}")]
    [ProducesResponseType<DeckFileView>(StatusCodes.Status200OK)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<DeckFileView> Change(string id, string file, DeckFileChange change)
        => files.ChangeAsync(id, file, change.Name, change.Note, null, actor, null, HttpContext.RequestAborted);

    [HttpPut("{file}/slides/{slide:guid}")]
    [ProducesResponseType<DeckFileView>(StatusCodes.Status200OK)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFileView> LinkSlide(string id, string file, Guid slide) => files.LinkSlideAsync(id, file, slide, actor, null, HttpContext.RequestAborted);

    [HttpDelete("{file}/slides/{slide:guid}")]
    [ProducesResponseType<DeckFileView>(StatusCodes.Status200OK)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFileView> UnlinkSlide(string id, string file, Guid slide) => files.UnlinkSlideAsync(id, file, slide, actor, null, HttpContext.RequestAborted);

    [HttpPost("{file}/versions")]
    [RawBody]
    [OwnsBodyLimit]
    // The store counts the bytes against DeckFileLimits and answers with a sentence; a second limit would answer with none.
#pragma warning disable S5693
    [DisableRequestSizeLimit]
#pragma warning restore S5693
    [ProducesResponseType<DeckFileView>(StatusCodes.Status200OK)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status413PayloadTooLarge)]
    public Task<DeckFileView> Replace(string id, string file) => files.ReplaceAsync(id, file, Request.Body, Request.ContentLength, actor, null, HttpContext.RequestAborted);

    [HttpPost("{file}/versions/{number:int}/use")]
    [ProducesResponseType<DeckFileView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFileView> UseVersion(string id, string file, int number) => files.UseVersionAsync(id, file, number, actor, null, HttpContext.RequestAborted);

    [HttpGet("{file}/versions/{number:int}/content")]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK, "application/octet-stream", "text/plain")]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<PageFileResult> GetContent(string id, string file, int number)
    {
        var content = await files.OpenVersionAsync(id, file, number, actor, HttpContext.RequestAborted);
        return new PageFileResult(content.Name, content.ContentType, content.Content);
    }

    [HttpPost("{file}/hand-out")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> HandOut(string id, string file) => NoContentAfter(handOuts.HandOutAsync(id, file, actor, HttpContext.RequestAborted));

    [HttpDelete("{file}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Remove(string id, string file) => NoContentAfter(files.RemoveAsync(id, file, actor, null, HttpContext.RequestAborted));

    [HttpPost("{file}/restore")]
    [ProducesResponseType<DeckFileView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<DeckFileView> Restore(string id, string file) => files.RestoreAsync(id, file, actor, null, HttpContext.RequestAborted);
}
