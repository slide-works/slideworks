namespace SlideWorks.WebApi.Features.Pages.Mcp;

// get_page_file: where the file belongs, what an exact copy looks like and the curl line that saves one. Page is the page's
// short name, Owner its owner's display name and Url the page's address in the app.
public sealed record GetPageFileResult(
    string Id,
    string Path,
    string Page,
    string Owner,
    string LastChanged,
    long Bytes,
    string Sha256,
    string Curl,
    string Expires,
    string Url);
