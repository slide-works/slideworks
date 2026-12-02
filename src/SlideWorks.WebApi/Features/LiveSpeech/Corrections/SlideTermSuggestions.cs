using System.Text.RegularExpressions;
using SlideWorks.Core.Slides;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Translations;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// Terms from a deck's slides in the primary language that look technical, for the corrections card to offer: an inline code
// span, a word with an inner capital (useState, JavaScript), a word with a dot, underscore or slash (docker-compose.yml,
// api/v2) or a word mixing letters and digits (k8s). A dot, underscore or slash only counts in a word that has a letter.
public static partial class SlideTermSuggestions
{
    public const int MAX = 30;

    private static readonly char[] EDGE = [.. ".,;:!?()[]{}<>\"'“”‘’*"];

    public static IReadOnlyList<string> From(DeckSnapshot snapshot, IReadOnlySet<string> used)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var terms = new List<string>();
        foreach (var slide in snapshot.Slides)
        {
            var layout = snapshot.Template.FindLayout(slide.Layout);
            if (layout is null)
            {
                continue;
            }

            foreach (var line in TranslatableLines.Of(layout, SlideJson.Slots(slide)))
            {
                foreach (var piece in Pieces().Matches(line.Text).Select(m => m.Value))
                {
                    var term = piece.StartsWith('`') ? piece.Trim('`').Trim() : IfTechnical(piece.Trim(EDGE));
                    if (term.Length > 0 && TextSlot.Length(term) <= CorrectionLimits.MAX_SIDE && !used.Contains(term) && seen.Add(term))
                    {
                        terms.Add(term);
                        if (terms.Count == MAX)
                        {
                            return terms;
                        }
                    }
                }
            }
        }
        return terms;
    }

    private static string IfTechnical(string word)
    {
        var hasLetter = word.Any(char.IsLetter);
        var technical = hasLetter && (word.AsSpan().IndexOfAny('.', '_', '/') >= 0 || InnerCapital().IsMatch(word) || word.Any(char.IsDigit));
        return technical ? word : "";
    }

    [GeneratedRegex(@"`[^`\r\n]+`|[^\s`]+")]
    private static partial Regex Pieces();

    [GeneratedRegex(@"\p{Ll}\p{Lu}")]
    private static partial Regex InnerCapital();
}
