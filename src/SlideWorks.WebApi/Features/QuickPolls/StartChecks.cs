using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.QuickPolls;

// What a start is checked against without the database (C2): its body, with the 400's words, and whether a slide asks a
// question of its own.
public static class StartChecks
{
    private const int MAX_QUESTION = 120;
    private const int MAX_OPTION = 60;
    private const int OPTION_COUNT = 4;
    private const long MAX_LOWEST = 999_999_999;
    private const long MAX_HIGHEST = 1_000_000_000;
    private const long DEFAULT_LOWEST = 0;
    private const long DEFAULT_HIGHEST = 100;

    private const string WORD_CLOUD_LAYOUT = "word-cloud";
    private const string OPEN_TEXT_LAYOUT = "open-text";

    // The content of a body the preset can take, else a BadRequestException.
    public static QuickContent ContentOf(StartQuickPoll start)
    {
        // TODO: replaced by starting a quick word cloud or short text.
        if (start.Preset is QuickPreset.Cloud or QuickPreset.Text)
        {
            throw new BadRequestException("preset: not available yet");
        }
        if (start.Question?.Trim().Length > MAX_QUESTION)
        {
            throw new BadRequestException($"question: at most {MAX_QUESTION} characters");
        }
        CheckOneLine("question", start.Question);
        CheckOptions(start);
        CheckRange(start);
        // Both fit an int once the range is checked.
        var content = QuickPresets.Of(start.Preset, start.Question, start.Options, (int?)start.Lowest, (int?)start.Highest);
        return start.HideResults ? content with { Results = Core.Polls.PollResults.AfterClose } : content;
    }

    // A text a slide takes: one line, with no control characters. Those at the ends are trimmed off before it is stored.
    public static void CheckOneLine(string field, string? text)
    {
        if (text != null && text.Trim().Any(c => char.IsControl(c) || c is '\u2028' or '\u2029'))
        {
            throw new BadRequestException($"{field}: no line breaks or control characters");
        }
    }

    public static bool HasOwnQuestion(string layout)
        => QuestionTypes.RunsRounds(layout) || layout is QuizContent.LAYOUT or WORD_CLOUD_LAYOUT or OPEN_TEXT_LAYOUT;

    private static void CheckOptions(StartQuickPoll start)
    {
        if (start.Options is not { } options)
        {
            return;
        }
        if (start.Preset != QuickPreset.Abcd)
        {
            throw new BadRequestException("options: only on A / B / C / D");
        }
        if (options.Count != OPTION_COUNT)
        {
            throw new BadRequestException($"options: exactly {OPTION_COUNT} texts");
        }
        for (var i = 0; i < options.Count; i++)
        {
            if (options[i]?.Trim().Length > MAX_OPTION)
            {
                throw new BadRequestException($"options[{i}]: at most {MAX_OPTION} characters");
            }
            CheckOneLine($"options[{i}]", options[i]);
        }
        // Compared as they will show: trimmed, an empty one as its letter.
        var shown = "ABCD".Select((letter, i) => options[i]?.Trim() is { Length: > 0 } text ? text : letter.ToString());
        if (shown.Distinct(StringComparer.OrdinalIgnoreCase).Count() != OPTION_COUNT)
        {
            throw new BadRequestException("options: each answer must be different");
        }
    }

    private static void CheckRange(StartQuickPoll start)
    {
        if (start.Preset != QuickPreset.Number)
        {
            if (start.Lowest != null)
            {
                throw new BadRequestException("lowest: only on Number");
            }
            if (start.Highest != null)
            {
                throw new BadRequestException("highest: only on Number");
            }
            return;
        }
        var lowest = start.Lowest ?? DEFAULT_LOWEST;
        if (lowest is < 0 or > MAX_LOWEST)
        {
            throw new BadRequestException("lowest: must be 0 to 999,999,999");
        }
        var highest = start.Highest ?? DEFAULT_HIGHEST;
        if (highest <= lowest || highest > MAX_HIGHEST)
        {
            throw new BadRequestException("highest: must be above lowest and at most 1,000,000,000");
        }
    }
}
