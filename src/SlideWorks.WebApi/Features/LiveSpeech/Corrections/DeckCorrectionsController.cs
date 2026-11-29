using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// The deck's subtitle corrections list (C3), from the web or a device bearer. The deck's owner only; anyone else gets 404.
// A refused PUT answers 400 with a RefusalResponse whose error is corrections_missing, too_many_corrections, correction_empty,
// correction_too_long or duplicate_heard.
[Route("api/decks/{id}/corrections")]
public class DeckCorrectionsController(DeckCorrectionsCommands commands) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<DeckCorrectionsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckCorrectionsView> Get(string id) => commands.GetAsync(id);

    [HttpPut]
    [ProducesResponseType<DeckCorrectionsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<RefusalResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckCorrectionsView> Put(string id, [FromBody] PutDeckCorrectionsRequest? request) => commands.PutAsync(id, request);
}
