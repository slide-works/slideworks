using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// The models the app may download for speech to text (L4): any signed-in person, by cookie or device bearer.
[Route("api/speech/models")]
public class SpeechModelsController(ISpeechModels models) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<SpeechModelsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<SpeechModelsView> Get(CancellationToken cancellationToken) => models.ManifestAsync(cancellationToken);
}
