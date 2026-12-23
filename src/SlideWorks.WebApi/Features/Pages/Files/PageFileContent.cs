using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Features.Pages.Views;

namespace SlideWorks.WebApi.Features.Pages.Files;

// A file the caller may open. Page is null while the file is unattached. The caller disposes the content stream.
public sealed record PageFileContent(PageFileView File, PageRecord? Page, string ContentType, Stream Content);
