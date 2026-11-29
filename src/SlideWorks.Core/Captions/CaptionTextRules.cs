using System.Text.RegularExpressions;

namespace SlideWorks.Core.Captions;

// Fixed text rules for a caption line. Pure, never throws. The rules act only on Thai characters, whatever the language.
public static partial class CaptionTextRules
{
    public static string Apply(string text, string lang)
    {
        var squashed = RepeatMarks().Replace(text, "ๆ");
        var spaced = RepeatMarkBeforeWord().Replace(squashed, "ๆ ");
        var thaiThenLatin = ThaiThenLatin().Replace(spaced, "$1 $2");
        return LatinThenThai().Replace(thaiThenLatin, "$1 $2").Trim();
    }

    // ๆ repeated, with or without spaces between, is one ๆ.
    [GeneratedRegex(@"ๆ(?:\s*ๆ)+")]
    private static partial Regex RepeatMarks();

    // ๆ is followed by a space when another word follows.
    [GeneratedRegex(@"ๆ\s*(?=[\p{L}\p{N}])")]
    private static partial Regex RepeatMarkBeforeWord();

    [GeneratedRegex("([ก-๙])([a-zA-Z0-9])")]
    private static partial Regex ThaiThenLatin();

    [GeneratedRegex("([a-zA-Z0-9])([ก-๙])")]
    private static partial Regex LatinThenThai();
}
