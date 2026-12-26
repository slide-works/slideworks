namespace SlideWorks.Core.Polls.Questions;

// The bars a guess's range is drawn as (SW-10 C3): at most 20, each with the guesses counted in it.
public static class GuessBins
{
    private const int MOST = 20;

    // The widths are 1, 2, 2.5 and 5 times a power of ten, written here ten times over.
    private static readonly int[] _steps = [10, 20, 25, 50];

    // A range of 20 whole numbers or fewer has a bin per number. A wider one has bins of one width from lowest, where a
    // guess on a border counts in the higher bin; the last ends at highest, includes it and may be narrower.
    public static IReadOnlyList<QuestionResults.GuessBin> Of(int lowest, int highest, IReadOnlyList<int> guesses)
    {
        long span = (long)highest - lowest;
        var single = span < MOST;
        var width = single ? 1 : WidthFor(span);
        var counts = new int[single ? span + 1 : (span + width - 1) / width];
        foreach (var guess in guesses)
        {
            counts[Math.Min((guess - (long)lowest) / width, counts.Length - 1)]++;
        }

        return counts.Select((count, index) =>
        {
            var from = lowest + index * width;
            var to = single ? from : Math.Min(from + width, highest);
            return new QuestionResults.GuessBin((int)from, (int)to, count);
        }).ToList();
    }

    // The smallest whole width that covers the span in MOST bins or fewer.
    private static long WidthFor(long span)
    {
        var power = 1L;
        while (true)
        {
            var width = Array.Find(_steps, step => step * power % 10 == 0 && step * power / 10 * MOST >= span) * power / 10;
            if (width > 0)
            {
                return width;
            }

            power *= 10;
        }
    }
}
