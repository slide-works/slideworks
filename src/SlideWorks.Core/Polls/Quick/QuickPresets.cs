using System.Text.Json;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Slides.Layouts;

namespace SlideWorks.Core.Polls.Quick;

// The content of each preset (SW-619 C1). It checks nothing: the routes refuse what a preset can't take. The texts are
// English; a phone shows its own language's words for those of a preset nobody typed.
public static class QuickPresets
{
    private const string POLL_LAYOUT = "poll";
    private const string RATING_STATEMENT = "Rating";
    private const int RATING_MIN = 1;
    private const int RATING_MAX = 5;
    private const int NUMBER_LOWEST = 0;
    private const int NUMBER_HIGHEST = 100;

    private static readonly string[] _yesNo = ["Yes", "No"];
    private static readonly string[] _yesNoNotSure = ["Yes", "No", "Not sure"];
    private static readonly string[] _agree = ["Strongly agree", "Agree", "Neutral", "Disagree", "Strongly disagree"];
    private static readonly string[] _letters = ["A", "B", "C", "D"];

    // A blank question is stored as "". Options count only for A / B / C / D, lowest and highest only for Number.
    public static QuickContent Of(QuickPreset preset, string? question, IReadOnlyList<string>? options, int? lowest, int? highest)
    {
        var asked = question?.Trim() ?? "";
        return preset switch
        {
            QuickPreset.YesNo => Choice(asked, _yesNo),
            QuickPreset.YesNoNotSure => Choice(asked, _yesNoNotSure),
            QuickPreset.Agree => Choice(asked, _agree),
            QuickPreset.Abcd => Abcd(asked, options),
            QuickPreset.Rating => new QuickContent(
                ScalesQuestion.LAYOUT,
                JsonSerializer.Serialize(new { question = asked, statements = new[] { RATING_STATEMENT }, min = RATING_MIN, max = RATING_MAX }),
                Typed: false,
                PollResults.Live),
            QuickPreset.Number => new QuickContent(
                GuessQuestion.LAYOUT,
                JsonSerializer.Serialize(new { question = asked, lowest = lowest ?? NUMBER_LOWEST, highest = highest ?? NUMBER_HIGHEST }),
                Typed: false,
                PollResults.AfterClose),
            QuickPreset.Cloud => Open(WordCloudLayout.Definition.Name, asked),
            QuickPreset.Text => Open(OpenTextLayout.Definition.Name, asked),
            _ => throw new ArgumentOutOfRangeException(nameof(preset), preset, "Unknown preset."),
        };
    }

    // A word cloud or short text: the question alone, and its answers show as they arrive.
    private static QuickContent Open(string layout, string question)
        => new(layout, JsonSerializer.Serialize(new { question }), Typed: false, PollResults.Live);

    private static QuickContent Abcd(string question, IReadOnlyList<string>? options)
    {
        var typed = _letters.Select((_, i) => options?.ElementAtOrDefault(i)?.Trim()).ToList();
        var texts = _letters.Select((letter, i) => string.IsNullOrEmpty(typed[i]) ? letter : typed[i]!).ToList();
        return Choice(question, texts) with { Typed = typed.Any(text => !string.IsNullOrEmpty(text)) };
    }

    private static QuickContent Choice(string question, IReadOnlyList<string> options)
        => new(POLL_LAYOUT, JsonSerializer.Serialize(new { question, options }), Typed: false, PollResults.Live);
}
