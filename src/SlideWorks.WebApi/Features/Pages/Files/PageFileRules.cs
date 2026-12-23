namespace SlideWorks.WebApi.Features.Pages.Files;

// What a page file may be called, where its bytes are kept and how the server words its refusals.
public static class PageFileRules
{
    public const string FIELD = "files";

    public static string BlobKeyOf(string fileId) => $"page-files/{fileId}";

    // A label, never a path: it names the file on the machine of whoever downloads it.
    public static string CheckName(string? name)
        => name is { Length: > 0 and <= PageLimits.FILE_NAME_MAX } and not "." and not ".."
            && !name.Any(c => c is '/' or '\\' || char.IsControl(c))
            ? name
            : throw Refuse(PageErrorCodes.FILE_NAME_INVALID, "That file name can't be used.");

    public static PageRefusedException TooLarge() => Refuse(PageErrorCodes.FILE_TOO_LARGE, "That file is over 10 MB.");

    public static PageRefusedException TooMany() => Refuse(PageErrorCodes.TOO_MANY_FILES, "A page holds at most 10 files.");

    public static PageRefusedException NameTaken(string name) => Refuse(PageErrorCodes.FILE_NAME_TAKEN, $"This page already has a file called {name}.");

    public static PageRefusedException Unknown() => Refuse(PageErrorCodes.FILE_UNKNOWN, "That file isn't yours or is gone. Add it again.");

    private static PageRefusedException Refuse(string code, string message) => new(code, FIELD, message);
}
