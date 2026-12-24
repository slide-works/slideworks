using System.Text;
using SlideWorks.WebApi.Features.Previews.Mcp;

namespace SlideWorks.WebApi.Features.Render.Server;

// preview_deck's instructions with server previews on: which pictures came, what wasn't drawn and why, and what to do.
public static class ServerPreviewInstructions
{
    private const string UNAVAILABLE = "The server couldn't draw the slides. Tell the person, and don't install a browser. Give them the player link:";
    private const string BUSY = "The server is busy drawing other previews. Call preview_deck again in a minute.";

    public static string From(DeckToPreview deck, DeckSlidesDrawn drawn)
    {
        var text = new StringBuilder("# Look at the slides\n\n").Append(Status(deck, drawn));
        if (drawn.Drawn.Count == 0)
        {
            text.Append("\n\nRead `findings`: fix every error and warning.");
            // With no browser, the sentence above has given the link already.
            if (drawn.Stop != DeckSlidesStop.Unavailable)
            {
                text.Append(" The player link: ").Append(deck.PlayerUrl);
            }
            return text.ToString();
        }
        if (deck.LanguageName is { } language)
        {
            text.Append($"\n\nThe pictures are in {language}; lines without a current translation show in the primary language.");
        }
        return text
            .Append("\n\n1. **Look at every picture** before you say the deck is done.")
            .Append("\n2. Then read `findings`: fix every error and warning, and preview again. Notes are for your eyes: look at them.")
            .Append("\n3. If you can't see the pictures, give the person the player link: ")
            .Append(deck.PlayerUrl)
            .ToString();
    }

    private static string Status(DeckToPreview deck, DeckSlidesDrawn drawn)
    {
        if (deck.Numbers.Count == 0)
        {
            return "The deck has no slides yet.";
        }
        if (drawn.Drawn.Count == deck.Numbers.Count)
        {
            return "A picture of every slide asked for is attached to this result.";
        }

        var sentences = new List<string>();
        if (drawn.Drawn.Count > 0)
        {
            sentences.Add($"{SlideNumbers.Words(drawn.Drawn)} {(drawn.Drawn.Count == 1 ? "is" : "are")} attached.");
        }
        sentences.AddRange(drawn.Failed.Select(failed => $"Slide {failed.Number} couldn't be drawn: {failed.Reason.TrimEnd('.')}."));

        var were = drawn.NotDrawn.Count == 1 ? "wasn't" : "weren't";
        var left = drawn.NotDrawn.Count == 0 ? null : $"{SlideNumbers.Words(drawn.NotDrawn)} {were} drawn.";
        switch (drawn.Stop)
        {
            case DeckSlidesStop.OutOfTime:
                var again = SlideNumbers.Words(drawn.NotDrawn);
                sentences.Add($"{left} Call preview_deck again with {char.ToLowerInvariant(again[0])}{again[1..]}.");
                break;
            case DeckSlidesStop.Busy:
                // With nothing to report before it, the busy sentence says it all.
                if (sentences.Count > 0)
                {
                    sentences.Add(left!);
                }
                sentences.Add(BUSY);
                break;
            case DeckSlidesStop.Unavailable:
                if (sentences.Count > 0)
                {
                    sentences.Add(left!);
                }
                sentences.Add($"{UNAVAILABLE} {deck.PlayerUrl}");
                break;
        }
        return string.Join(" ", sentences);
    }
}
