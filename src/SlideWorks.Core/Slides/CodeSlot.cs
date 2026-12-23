using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace SlideWorks.Core.Slides;

// Source code (C1): a string that keeps its leading and trailing spaces and its blank lines. \n is the only line
// break, and only when maxLines is over 1. A tab or any other control character is refused, so a line's width in
// columns is its length in characters (wide characters count as 2, CodeFit). It is not a TextSlot, so a slide's
// translatable lines never include code or a file name.
public sealed class CodeSlot(int maxLength, int maxLines) : ISlotType
{
    public int MaxLength { get; } = maxLength;

    public int MaxLines { get; } = maxLines;

    public string Expected => "code";

    public string Kind => "code";

    public JsonObject ToJsonSchema() => new()
    {
        ["type"] = "string",
        ["minLength"] = 1,
        ["maxLength"] = MaxLength,
        ["description"] = MaxLines > 1
            ? $"Source code with leading spaces kept. Use \\n between lines, at most {MaxLines} lines; a trailing newline counts as a line. No tabs: use spaces."
            : "A single line. No tabs: use spaces.",
    };

    public void Validate(JsonElement value, string path, SlotValidation validation)
    {
        if (value.ValueKind != JsonValueKind.String)
        {
            validation.Fail(path, $"expected {Expected}");
            return;
        }

        var text = value.GetString() ?? "";
        if (text.All(c => char.IsWhiteSpace(c) || char.GetUnicodeCategory(c) == UnicodeCategory.Format))
        {
            validation.Fail(path, "must not be empty");
            return;
        }

        if (text.Any(c => c is '\r' or '\u2028' or '\u2029' || (c == '\n' && MaxLines <= 1)))
        {
            validation.Fail(path, MaxLines > 1 ? "use \\n for a line break" : "line breaks are not allowed here");
            return;
        }

        if (text.Contains('\t'))
        {
            validation.Fail(path, "use spaces, not tabs");
            return;
        }

        if (text.Any(c => c != '\n' && char.IsControl(c)))
        {
            validation.Fail(path, "control characters are not allowed");
            return;
        }

        var lines = Lines(text);
        if (lines.Count > MaxLines)
        {
            validation.Fail(path, $"at most {MaxLines} lines (got {lines.Count})");
            return;
        }

        // The UTF-16 check is O(1); counting grapheme clusters walks the whole text.
        if (text.Length > MaxLength * TextSlot.UTF16_UNITS_PER_CHARACTER)
        {
            validation.Fail(path, $"at most {MaxLength} characters (the text is far over that)");
            return;
        }

        var length = TextSlot.Length(text.Replace("\n", "", StringComparison.Ordinal)) + lines.Count - 1;
        if (length > MaxLength)
        {
            validation.Fail(path, $"at most {MaxLength} characters (got {length})");
        }
    }

    // The lines of a code text. A blank line is a line, so is the one a trailing \n ends.
    public static IReadOnlyList<string> Lines(string text) => text.Split('\n');
}
