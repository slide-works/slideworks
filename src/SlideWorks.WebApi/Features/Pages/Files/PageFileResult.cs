using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace SlideWorks.WebApi.Features.Pages.Files;

// Sends a page's file or a deck's, always as a download and never as something a browser runs or shows: an attachment, nosniff, a
// Content-Security-Policy that sandboxes it and forbids every load, and no caching, as who may read it can change.
public sealed class PageFileResult(string name, string contentType, Stream content, EntityTagHeaderValue? entityTag = null) : IActionResult
{
    public PageFileResult(PageFileContent file)
        : this(file.File.Name, file.ContentType, file.Content)
    {
    }

    public const string CONTENT_SECURITY_POLICY = "default-src 'none'; sandbox";
    public const string CACHE_CONTROL = "private, no-store";

    public Task ExecuteResultAsync(ActionContext context)
    {
        var headers = context.HttpContext.Response.Headers;
        headers.CacheControl = CACHE_CONTROL;
        headers.XContentTypeOptions = "nosniff";
        headers.ContentSecurityPolicy = CONTENT_SECURITY_POLICY;
        var disposition = new ContentDispositionHeaderValue("attachment");
        disposition.SetHttpFileName(name);
        headers.ContentDisposition = disposition.ToString();
        // With a tag the download can go on where it stopped: ranges are served, and If-Range is checked against it.
        var result = new FileStreamResult(content, contentType) { EntityTag = entityTag, EnableRangeProcessing = entityTag is not null };
        return result.ExecuteResultAsync(context);
    }
}
