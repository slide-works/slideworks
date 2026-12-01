using System.Text.RegularExpressions;

namespace SlideWorks.Core.Captions;

// Applies a deck's corrections list to a caption line. Pure, never throws.
// Each Heard becomes its Meant, case-insensitively. A Heard with no Thai matches whole words only; a Heard with Thai
// matches as a plain substring (Thai has no spaces between words). The longest Heard wins where matches overlap, and
// everything is replaced in one pass, so text a replacement produced is never replaced again.
public static class CorrectionRules
{
    // \w minus the Thai block: .NET counts Thai letters and marks as word characters, but a Latin term touching Thai
    // (the text has no spaces yet) is still a whole word.
    private const string WordCharacter = @"[\w-[\u0E00-\u0E7F]]";

    private static readonly TimeSpan Timeout = TimeSpan.FromMilliseconds(50);

    public static string Apply(string text, IReadOnlyList<DeckCorrection> corrections)
    {
        var usable = corrections
            .Where(correction => !string.IsNullOrWhiteSpace(correction.Heard))
            .GroupBy(correction => correction.Heard, StringComparer.OrdinalIgnoreCase)
            .Select(group => group.First())
            .OrderByDescending(correction => correction.Heard.Length)
            .ToList();
        if (usable.Count == 0 || text.Length == 0)
        {
            return text;
        }
        var alternatives = usable.Select(correction => ContainsThai(correction.Heard)
            ? $"({Regex.Escape(correction.Heard)})"
            : $"((?<!{WordCharacter}){Regex.Escape(correction.Heard)}(?!{WordCharacter}))");
        var pattern = new Regex(string.Join('|', alternatives), RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, Timeout);
        try
        {
            return pattern.Replace(text, match =>
            {
                for (var index = 0; index < usable.Count; index++)
                {
                    if (match.Groups[index + 1].Success)
                    {
                        return usable[index].Meant;
                    }
                }
                return match.Value;
            });
        }
        catch (RegexMatchTimeoutException)
        {
            // Never throws: a line the pattern cannot finish in time goes on uncorrected.
            return text;
        }
    }

    private static bool ContainsThai(string value) => value.Any(character => character is >= 'ก' and <= '๙');
}
