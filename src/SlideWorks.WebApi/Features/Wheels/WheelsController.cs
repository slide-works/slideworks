using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Wheels.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Wheels;

// The player's own spin (SW-623 C6). Who may call is who may present the deck (PollAccess): 404 for a deck the caller
// can't view, 403 for one they can view but not present.
[Route("api/decks/{id}/wheels/{key}")]
public class WheelsController(PollAccess access, IWheelSpins spins) : ApiControllerBase
{
    private const string FORBIDDEN = "Only a person who can present the deck can spin its wheel";

    [HttpPost("spin")]
    [ProducesResponseType<PresentationWheel>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PresentationWheel> Spin(string id, string key, WheelSoFar soFar)
        => access.RunAsync(id, () => spins.SpinAsync(id, key, soFar), FORBIDDEN);
}
