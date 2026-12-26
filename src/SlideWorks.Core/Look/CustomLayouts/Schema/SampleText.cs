using System.Text;

namespace SlideWorks.Core.Look.CustomLayouts.Schema;

// Text of an exact length for the review page. Of is the worst case the maximum render is measured with:
// words of 4 to 9 letters with single spaces, and wide letters (m, w) in every third word, so it is
// deliberately not real prose. Readable is what an ordinary slide says, in real words. Both are pure:
// the same arguments always give the same text.
internal static class SampleText
{
    private const string NARROW = "abcdefghijklnopqrstuvxyz";
    private const int MIN_WORD = 4;
    private const int MAX_WORD = 9;
    private const int SEPARATED = MAX_WORD + 1;

    private static readonly string[] Prose =
        "Small teams ship every week and learn what works before the next big release starts so plans stay honest and short".Split(' ');

    // The words that close a text, by length: the first list holds one letter, the last MAX_WORD letters.
    private static readonly string[][] Closing =
    [
        ["a", "I"],
        ["on", "so", "up"],
        ["now", "day", "one"],
        ["week", "team", "plan"],
        ["today", "ships", "learn"],
        ["weekly", "review", "launch"],
        ["planned", "release", "shipped"],
        ["progress", "feedback", "together"],
        ["customers", "questions", "decisions"],
    ];

    // index picks where the words start, so the items of a list don't all read the same.
    public static string Readable(int length, int index)
    {
        var text = new StringBuilder(length);
        var next = index * 3;
        while (length - text.Length > MAX_WORD)
        {
            text.Append(Prose[next % Prose.Length]).Append(' ');
            next++;
        }

        // What is left is filled by one word of exactly that length.
        var closing = Closing[length - text.Length - 1];
        return text.Append(closing[index % closing.Length]).ToString();
    }

    public static string Of(int length)
    {
        if (length < MIN_WORD)
        {
            return Word(Math.Max(length, 1), 0);
        }

        var words = (length + SEPARATED) / SEPARATED;
        var letters = length - (words - 1);
        var text = new StringBuilder(length);
        for (var i = 0; i < words; i++)
        {
            var size = letters / words + (i >= words - letters % words ? 1 : 0);
            text.Append(i == 0 ? "" : " ").Append(Word(size, i));
        }

        return text.ToString();
    }

    private static char Wide(int position) => position / 2 % 2 == 0 ? 'm' : 'w';

    private static string Word(int size, int index)
    {
        var word = new StringBuilder(size);
        for (var position = 0; position < size; position++)
        {
            word.Append(index % 3 == 2 && position % 2 == 0 ? Wide(position) : NARROW[((index * 7) + (position * 5)) % NARROW.Length]);
        }

        return word.ToString();
    }
}
