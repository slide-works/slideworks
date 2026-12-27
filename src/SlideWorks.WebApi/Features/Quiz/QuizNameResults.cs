using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Quiz;

// QuizNameResult on the wire (quiz-actions.json): 200 { name } or 409 { error: "name_taken", suggestion }.
public static class QuizNameResults
{
    public const string NAME_TAKEN = "name_taken";

    public static IActionResult ToActionResult(QuizNameResult result) => result switch
    {
        QuizNameResult.Accepted accepted => new OkObjectResult(new QuizName(accepted.Name)),
        QuizNameResult.Taken taken => new ConflictObjectResult(new QuizNameTaken(NAME_TAKEN, taken.Suggestion)),
        _ => throw new InvalidOperationException($"Unknown name result {result.GetType().Name}"),
    };
}
