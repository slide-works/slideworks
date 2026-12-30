using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Tests.ServerPreviews;

// With server previews on, nothing an agent reads may send it to get a browser. Call this on every text a tool of the on
// side returns, and on its descriptions.
public static partial class BrowserWords
{
    private const string ALLOWED = "don't install a browser";

    private static readonly string[] BANNED = ["playwright", "chromium", "node ", ".mjs", "install", "your own computer"];

    public static void ShouldNotAppearIn(string text)
    {
        var rest = text.Replace(ALLOWED, "", StringComparison.OrdinalIgnoreCase);
        var found = BANNED.Where(word => rest.Contains(word, StringComparison.OrdinalIgnoreCase)).ToList();
        found.ShouldBeEmpty($"The text sends an agent to a browser:\n{text}");
        Commands().IsMatch(rest).ShouldBeFalse($"The text sends an agent to a browser:\n{text}");
    }

    // Whole words only: a random deck id can hold "npx".
    [GeneratedRegex(@"(?<![\w-])(npx|npm)(?![\w-])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Commands();
}
