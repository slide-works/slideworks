namespace SlideWorks.WebApi.Features.Polls;

// The one rule for whether texts have kept their places (SW-10 C4). Answers are known by position, so what a position says
// can't move to another one (trimmed, ignoring case). A text that is gone, with new words in its place, is a rewording.
public static class TextPlaces
{
    // The first position that now holds the text another position had, and that other position, or null.
    public static (int Position, int Taken)? FirstMoved(IReadOnlyList<string> was, IReadOnlyList<string> now)
    {
        var before = was.Select(Normal).ToList();
        for (var position = 0; position < now.Count; position++)
        {
            var text = Normal(now[position]);
            if (position < was.Count && text == before[position])
            {
                continue;
            }
            var taken = before.IndexOf(text);
            if (taken >= 0)
            {
                return (position, taken);
            }
        }
        return null;
    }

    private static string Normal(string text) => text.Trim().ToLowerInvariant();
}
