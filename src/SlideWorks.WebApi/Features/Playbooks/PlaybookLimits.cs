using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Features.Playbooks;

// The limits of a playbook (D16) and the shapes C1 allows. The database check constraints use the same numbers.
public static partial class PlaybookLimits
{
    public const int NAME_MAX = 80;

    public const int SHORT_NAME_MIN = 2;

    public const int SHORT_NAME_MAX = 40;

    public const int PURPOSE_MAX = 160;

    public const int PROMPT_MAX = 50_000;

    public const int INPUTS_MAX = 25;

    public const int INPUT_NAME_MAX = 32;

    public const int INPUT_DESCRIPTION_MAX = 200;

    public const int INPUT_EXAMPLE_MAX = 120;

    public static bool IsShortName(string value) => value.Length is >= SHORT_NAME_MIN and <= SHORT_NAME_MAX && ShortNameRegex().IsMatch(value);

    public static bool IsInputName(string value) => InputNameRegex().IsMatch(value);

    [GeneratedRegex("^[a-z0-9][a-z0-9-]*[a-z0-9]$")]
    private static partial Regex ShortNameRegex();

    [GeneratedRegex("^[a-z0-9_]{1,32}$")]
    private static partial Regex InputNameRegex();
}
