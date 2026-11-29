using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeakerView;

// The speaker's phone shows the slides in WebViews on a short-lived render link (L7), by cookie or device bearer.
[Route("api/decks/{id}/speaker-view")]
public class SpeakerViewController(ISpeakerViews views) : ApiControllerBase
{
    [HttpPost]
    [ProducesResponseType<SpeakerViewToken>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SpeakerViewToken> Issue(string id) => views.IssueAsync(id);
}
