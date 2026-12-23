using SlideWorks.WebApi.Features.Playbooks;

namespace SlideWorks.WebApi.Features.Pages;

// The limits of a page and of a playbook's parts (SW-1430 D11). The database check constraints use the same numbers.
public static class PageLimits
{
    public const int NAME_MAX = 80;

    public const int SHORT_NAME_MIN = 2;

    public const int SHORT_NAME_MAX = 40;

    public const int PURPOSE_MAX = 160;

    public const int TEXT_MAX = 50_000;

    public const int PARTS_MAX = 20;

    public const int FILES_MAX = 10;

    public const long FILE_BYTES_MAX = 10 * 1024 * 1024;

    public const int FILE_NAME_MAX = 120;

    // One short-name rule for pages and playbooks.
    public static bool IsShortName(string value) => PlaybookLimits.IsShortName(value);
}
