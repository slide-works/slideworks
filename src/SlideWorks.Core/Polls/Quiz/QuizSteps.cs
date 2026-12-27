using System.Text.Json;

namespace SlideWorks.Core.Polls.Quiz;

// A quiz slide's steps, in order: the start; each question, then its leaderboard when it has one; then the winners with
// none, one, two and three places revealed. A step's number is its index. The client's quizSteps gives the same list
// (src/contracts/quiz-steps.json).
public static class QuizSteps
{
    private const int PLACES = 3;

    // Empty for slots that don't list questions as objects: a slide made on a template's own quiz layout.
    public static IReadOnlyList<QuizStep> Of(JsonElement slots)
    {
        if (slots.ValueKind != JsonValueKind.Object
            || !slots.TryGetProperty("questions", out var questions)
            || questions.ValueKind != JsonValueKind.Array
            || questions.GetArrayLength() == 0
            || questions.EnumerateArray().Any(q => q.ValueKind != JsonValueKind.Object))
        {
            return [];
        }

        var steps = new List<QuizStep> { new(QuizStepStage.Start, null, 0) };
        var number = 0;
        foreach (var question in questions.EnumerateArray())
        {
            number++;
            steps.Add(new QuizStep(QuizStepStage.Question, number, 0));
            if (question.TryGetProperty("leaderboard", out var board) && board.ValueKind == JsonValueKind.True)
            {
                steps.Add(new QuizStep(QuizStepStage.Board, number, 0));
            }
        }

        steps.AddRange(Enumerable.Range(0, PLACES + 1).Select(revealed => new QuizStep(QuizStepStage.Winners, null, revealed)));
        return steps;
    }
}
