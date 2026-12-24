using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Files;

// A page's files. A file the caller may not open is NotFoundException, the same as an unknown one; a refusal is a
// PageRefusedException about the field "files" and writes nothing.
public interface IPageFiles
{
    // The page's live files in order. The caller has already found the page visible.
    Task<IReadOnlyList<PageFileView>> ListAsync(string pageId);

    // An entry for every id asked for.
    Task<IReadOnlyDictionary<string, PageFileCount>> CountsAsync(IReadOnlyCollection<string> pageIds);

    // Stores an unattached file of the actor's.
    Task<PageFileView> UploadAsync(ICurrentActor actor, string? name, Stream content, CancellationToken ct);

    // For someone who may save the page: a one-time address to PUT the bytes to. The file will be theirs.
    Task<PageFileLink> StartUploadAsync(ICurrentActor actor, string pageId, string? name);

    // Uses up the token, then stores an unattached file. A token that is unknown, used or expired, or whose person may no
    // longer save the page, is NotFound.
    Task<PageFileView> CompleteUploadAsync(string token, Stream content, CancellationToken ct);

    Task<PageFileContent> OpenAsync(ICurrentActor actor, string fileId, CancellationToken ct);

    // An address that downloads the file for as long as the actor may open it, until it expires.
    Task<PageFileLink> StartDownloadAsync(ICurrentActor actor, string fileId);

    // What a download address answers, checked again on every use.
    Task<PageFileContent> OpenDownloadAsync(string token, CancellationToken ct);
}
