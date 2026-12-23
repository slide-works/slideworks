namespace SlideWorks.WebApi.Features.Pages;

// The codes of a PageRefusedException, as they appear on the wire and in MCP tool errors.
public static class PageErrorCodes
{
    public const string NAME_INVALID = "name_invalid";
    public const string SHORT_NAME_INVALID = "short_name_invalid";
    public const string SHORT_NAME_TAKEN = "short_name_taken";
    public const string PURPOSE_INVALID = "purpose_invalid";
    public const string TEXT_INVALID = "text_invalid";

    // The refusals about a page's files.
    public const string FILE_TOO_LARGE = "file_too_large";
    public const string TOO_MANY_FILES = "too_many_files";
    public const string FILE_NAME_TAKEN = "file_name_taken";
    public const string FILE_NAME_INVALID = "file_name_invalid";
    public const string FILE_UNKNOWN = "file_unknown";

    // Someone other than the owner tries to change a page they can read. A page nobody can see is 404 instead.
    public const string NOT_OWNER = "not_owner";

    // The page changed after the caller read it. Answered as 409, every other code as 400.
    public const string REVISION_STALE = "revision_stale";
}
