using System.Text.Json;
using SlideWorks.Core.Polls.Quiz;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class QuizLayout
{
    private const string PICK = "pick";
    private const string TRUE_FALSE = "true-false";

    public static LayoutDefinition Definition { get; } = new("quiz", "Quiz slide: 1 to 20 questions on one slide, which the room answers on their phones for points while the deck is live, with a leaderboard and winners. Use it to test what people know or remember; use poll to ask what they think. Each question is a pick of 2 to 4 options or a true-false. The correct answers are never slots: they go in quiz.correct on add_slide, with the scoring, time limit and opening, or later on update_slide. Everyone who can open the deck can read the slots, so they can read the questions before the quiz.", LayoutSurface.Dark,
    [
        Req("title", new TextSlot(120)),
        Req("questions", new ListSlot(Obj(
            Req("question", new TextSlot(120)),
            Opt("kind", new EnumSlot(PICK, TRUE_FALSE) { Default = PICK }),
            Opt("options", new ListSlot(new TextSlot(60), 2, 4), "For a pick question: 2 to 4 answers, no two the same ignoring case and spaces at the ends. Leave out for true-false, whose answers are True (1) and False (2)") with { InSample = true },
            Opt("leaderboard", new BooleanSlot(), "true shows the leaderboard after this question; not on the last one, which the winners follow")), 1, 20)),
    ], StepPlan.Always(slots => Math.Max(0, QuizSteps.Of(slots).Count - 1), "one per question, one per `leaderboard` that is true, and 4 for the winners"), Rule);

    private static void Rule(JsonElement slots, string path, SlotValidation validation)
    {
        var questions = slots.GetProperty("questions").EnumerateArray().ToArray();
        for (var index = 0; index < questions.Length; index++)
        {
            var at = $"{path}.questions[{index}]";
            CheckOptions(questions[index], $"{at}.options", validation);
            if (index == questions.Length - 1
                && ObjectSlot.IsPresent(questions[index], "leaderboard", out var board)
                && board.ValueKind == JsonValueKind.True)
            {
                validation.Fail($"{at}.leaderboard", "the winners follow the last question");
            }
        }
    }

    // Answers are told apart by their text on the phones, so two can't read the same.
    private static void CheckOptions(JsonElement question, string path, SlotValidation validation)
    {
        var trueFalse = ObjectSlot.IsPresent(question, "kind", out var kind) && kind.GetString() == TRUE_FALSE;
        var sent = ObjectSlot.IsPresent(question, "options", out var options);
        if (trueFalse)
        {
            if (sent)
            {
                validation.Fail(path, "leave it out for a true-false question, whose answers are True and False");
            }

            return;
        }

        if (!sent)
        {
            validation.Fail(path, "required for a pick question: 2 to 4 answers");
            return;
        }

        var seen = new List<string>();
        foreach (var (option, index) in options.EnumerateArray().Select((o, i) => (o.GetString()!.Trim(), i)))
        {
            var first = seen.FindIndex(s => string.Equals(s, option, StringComparison.OrdinalIgnoreCase));
            if (first >= 0)
            {
                validation.Fail($"{path}[{index}]", $"the same text as options[{first}]; each answer needs its own text");
            }

            seen.Add(option);
        }
    }
}
