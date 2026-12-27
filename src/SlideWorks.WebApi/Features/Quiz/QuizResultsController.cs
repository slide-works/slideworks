using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Quiz;

// Who picked what, after the talk (C14). It holds names, answers and correct options, so it is for people who can present the deck (PollAccess): 404 for a deck the caller can't view, 403 for one they can view but not
// present. A run that isn't a played quiz of this deck is 404.
[Route("api/decks/{id}/quiz-results")]
public class QuizResultsController(PollAccess access, QuizResultsReader reader, IDisplayDates dates) : ApiControllerBase
{
    private const string FORBIDDEN = "Only a person who can present the deck can read its quiz results";
    private const string NOT_FOUND_RUN = "Quiz results not found";

    [HttpGet]
    [ProducesResponseType<QuizResultsList>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<QuizResultsList> List(string id) => access.RunAsync(id, async () => new QuizResultsList(
        [.. (await reader.ListAsync(id)).Select(q => new QuizResultsEntry(q.Run.ToString(), q.Title, dates.Format(q.StartedAt)))]),
        FORBIDDEN);

    [HttpGet("{run:guid}")]
    [ProducesResponseType<QuizResults>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<QuizResults> Get(string id, Guid run)
        => access.RunAsync(id, async () => await reader.ReadAsync(await PlayedAsync(id, run)), FORBIDDEN);

    private async Task<PlayedQuiz> PlayedAsync(string id, Guid run)
        => await reader.FindAsync(id, run) ?? throw new NotFoundException(NOT_FOUND_RUN);
}
