using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Previews;

// Whether this server draws previews, for the words the app says about them. It answers with the setting off too.
[Route("api/preview-setting")]
public class PreviewSettingController(ServerPreviews previews) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<PreviewSettingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public PreviewSettingView Get() => new(previews.On);
}
