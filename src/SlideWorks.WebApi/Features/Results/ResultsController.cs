using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// What the room said in a deck's talks (K5), for people who can present it (K1, PollAccess): 404 for a deck the caller can't
// view, 403 for one they can view but not present. Access is checked before anything is read.
[Route("api/decks/{id}/results")]
[ResponseCache(NoStore = true)]
public class ResultsController(PollAccess access, ITalkList talks, ITalkViews views, ITalkAnswers answers) : ApiControllerBase
{
    private const string FORBIDDEN = "Only people who can present this deck can see its results";
    private const string NEGATIVE_AFTER = "after: must be 0 or more";
    private const int PAGE = 100;

    [HttpGet]
    [ProducesResponseType<TalkList>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<TalkList> List(string id, CancellationToken ct)
        => access.RunAsync(id, () => talks.ReadAsync(id, ct), FORBIDDEN);

    [HttpGet("{talk:guid}")]
    [ProducesResponseType<TalkView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<TalkView> Get(string id, Guid talk, CancellationToken ct)
        => access.RunAsync(id, () => views.ReadAsync(id, talk, ct), FORBIDDEN);

    [HttpGet("rounds/{round:guid}/answers")]
    [ProducesResponseType<AnswerPage>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<AnswerPage> Answers(string id, Guid round, [FromQuery] int? after, CancellationToken ct)
        => access.RunAsync(id, () => answers.PageAsync(id, round, After(after), PAGE, ct), FORBIDDEN);

    private static int After(int? after)
        => after is null or >= 0 ? after ?? 0 : throw new BadRequestException(NEGATIVE_AFTER);
}
