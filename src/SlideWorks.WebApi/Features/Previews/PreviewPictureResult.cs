using Microsoft.AspNetCore.Mvc;

namespace SlideWorks.WebApi.Features.Previews;

// A preview slide's PNG. No cache keeps it: the preview is one person's, and it is deleted.
public sealed class PreviewPictureResult(byte[] png) : IActionResult
{
    public Task ExecuteResultAsync(ActionContext context)
    {
        var headers = context.HttpContext.Response.Headers;
        headers.CacheControl = "private, no-store";
        headers.XContentTypeOptions = "nosniff";
        return new FileContentResult(png, "image/png").ExecuteResultAsync(context);
    }
}
