using System.Globalization;
using System.Text;

namespace SlideWorks.Core.Slides;

// How large code can be drawn (C1). The type size is the whole number at or below
//   min(32, (w - 96) / (0.6 * columns), (h - 112) / (1.6 * lines))
// where w is the width of one panel: 1680 for one, 816 for each of two 48 px apart. The 96 and the 112 are the
// window's padding and bar. A wide (CJK) character counts as 2 columns. Two panels share the smaller size. Below 24
// the code is refused. The client's drawings/codeFit.ts is pinned to the same table, contracts/code-fit.json.
public static class CodeFit
{
    public const int MIN_SIZE = 24;

    public const int MAX_SIZE = 32;

    public const int MAX_LINES = 12;

    // The slide's code area: 580 px tall, or 470 with a callout under it.
    public const int SLIDE_WIDTH = 1680;
    public const int SLIDE_HEIGHT = 580;
    public const int SLIDE_HEIGHT_WITH_CALLOUT = 470;

    // How far past the body (SlideFit.BODY_HEIGHT) the window and a callout may reach: seven lines and a two-line callout
    // come to 620.8, and shorter code is drawn larger, so one pixel keeps seven lines from being worse than nine.
    public const double BODY_TOLERANCE = 1;

    private const int GAP = 48;
    private const int PADDING = 96;
    private const int BAR = 112;

    // Decimal, so that a size that falls exactly on a whole number (110 columns in 1680 px is 24) is not lost to
    // floating point.
    private const decimal GLYPH = 0.6m;
    private const decimal LEADING = 1.6m;

    public static string Refusal(int lines, int columns) =>
        $"too much code to read from the back of a room: {lines} lines, longest {columns} characters. Cut it to the lines that make the point";

    // One panel's own size, at the width of its panel. Never above MAX_SIZE; below MIN_SIZE it cannot be read.
    public static int SizeOf(CodeExtent panel, int width, int height, bool two)
    {
        var panelWidth = two ? (decimal)(width - GAP) / 2 : width;
        var byWidth = (panelWidth - PADDING) / (GLYPH * Math.Max(1, panel.Columns));
        var byHeight = (height - BAR) / (LEADING * Math.Max(1, panel.Lines));
        return (int)Math.Floor(Math.Min(MAX_SIZE, Math.Min(byWidth, byHeight)));
    }

    // The size every panel is drawn at: the smaller of their own. Null when any panel's own size is under MIN_SIZE.
    public static int? FontSize(IReadOnlyList<CodeExtent> panels, int width, int height)
    {
        var sizes = panels.Select(p => SizeOf(p, width, height, panels.Count > 1)).ToArray();
        return sizes.Length == 0 || sizes.Min() < MIN_SIZE ? null : sizes.Min();
    }

    // The drawn window's height: its bar and padding plus the lines.
    public static double WindowHeight(int lines, int size) => (double)(BAR + (LEADING * lines * size));

    // What a text takes: its lines and its longest line in columns.
    public static CodeExtent Extent(string text)
    {
        var lines = CodeSlot.Lines(text);
        return new CodeExtent(lines.Count, lines.Max(Columns));
    }

    // A line's width in columns: a wide character counts 2, a combining mark or a joined emoji with its base 0.
    public static int Columns(string line)
    {
        var columns = 0;
        var elements = StringInfo.GetTextElementEnumerator(line);
        while (elements.MoveNext())
        {
            columns += IsWide(Rune.GetRuneAt((string)elements.Current, 0).Value) ? 2 : 1;
        }

        return columns;
    }

    private static bool IsWide(int code) => code is
        (>= 0x1100 and <= 0x115F)
        or (>= 0x2E80 and <= 0x303E)
        or (>= 0x3041 and <= 0xA4CF)
        or (>= 0xAC00 and <= 0xD7A3)
        or (>= 0xF900 and <= 0xFAFF)
        or (>= 0xFE30 and <= 0xFE6F)
        or (>= 0xFF00 and <= 0xFF60)
        or (>= 0xFFE0 and <= 0xFFE6)
        or 0x1F004
        or 0x1F0CF
        or 0x1F18E
        or (>= 0x1F191 and <= 0x1F19A)
        or (>= 0x1F200 and <= 0x1F265)
        or (>= 0x1F300 and <= 0x1F64F)
        or (>= 0x1F680 and <= 0x1F6C5)
        or 0x1F6CC
        or (>= 0x1F6D0 and <= 0x1F6D2)
        or (>= 0x1F6D5 and <= 0x1F6D7)
        or (>= 0x1F6DC and <= 0x1F6DF)
        or (>= 0x1F6EB and <= 0x1F6EC)
        or (>= 0x1F6F4 and <= 0x1F6FC)
        or (>= 0x1F7E0 and <= 0x1F7EB)
        or 0x1F7F0
        or (>= 0x1F900 and <= 0x1F9FF)
        or (>= 0x1FA70 and <= 0x1FAF8)
        or (>= 0x20000 and <= 0x3FFFD);
}
