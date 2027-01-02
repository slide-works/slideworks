using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// A talk's results as a download (SW-12 K7), for people who can present the deck (K1, PollAccess).
[Route("api/decks/{id}/results")]
[ResponseCache(NoStore = true)]
public class ResultsCsvController(PollAccess access, ResultsCsvDownload download) : ApiControllerBase
{
    private const string FORBIDDEN = "Only people who can present this deck can see its results";

    [HttpGet("{talk:guid}/csv")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK, "text/csv")]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<IActionResult> Download(string id, Guid talk, CancellationToken ct)
        => access.RunAsync(id, () => download.DownloadAsync(id, talk, ct), FORBIDDEN);
}
