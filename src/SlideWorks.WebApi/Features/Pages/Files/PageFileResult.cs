using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace SlideWorks.WebApi.Features.Pages.Files;

// Sends a page's file or a deck's, always as a download and never as something a browser runs or shows: an attachment, nosniff, a
// Content-Security-Policy that sandboxes it and forbids every load, and no caching, as who may read it can change.
public sealed class PageFileResult(string name, string contentType, Stream content) : IActionResult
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
        return new FileStreamResult(content, contentType).ExecuteResultAsync(context);
    }
}
