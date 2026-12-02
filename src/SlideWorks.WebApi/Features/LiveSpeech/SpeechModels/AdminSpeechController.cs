using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity.Gate;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// Admins choose which speech model is active per language and see how the models perform (L5). Every write answers the
// whole refreshed view.
[Route("api/admin/speech")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminSpeechController(ISpeechModels models) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<AdminSpeechView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminSpeechView> Get(CancellationToken cancellationToken) => models.AdminViewAsync(cancellationToken);

    [HttpPost("models")]
    [ProducesResponseType<AdminSpeechView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminSpeechView> Add(AdminSpeechModelInput input, CancellationToken cancellationToken)
        => models.AddAsync(input, cancellationToken);

    [HttpPut("models/{id}/active")]
    [ProducesResponseType<AdminSpeechView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<AdminSpeechView> Activate(string id, CancellationToken cancellationToken)
        => models.ActivateAsync(id, cancellationToken);

    [HttpDelete("models/{id}")]
    [ProducesResponseType<AdminSpeechView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminSpeechView> Remove(string id, CancellationToken cancellationToken)
        => models.RemoveAsync(id, cancellationToken);
}
