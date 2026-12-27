using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Quiz;

// The presenter's quiz routes (C7). Slide is the 1-based slide number. Who may call is the poll's rule (PollAccess): 404 for
// a deck the caller can't view, 403 for one they can view but not present. A slide that isn't a quiz is 404, and a refused
// action 409 { "error": "not_live" | "wrong_phase" }.
[Route("api/decks/{id}/quiz/{slide:int:min(1)}")]
public class QuizController(PollAccess access, IQuizRounds rounds, IQuizPlayers players) : ApiControllerBase
{
    [HttpPost("start")]
    [ProducesResponseType<PollControlView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PollControlView> Start(string id, int slide, QuizActionRequest at) => access.RunAsync(id, () => rounds.StartAsync(id, slide, at));

    // A null view (the round was closed, but the slide no longer reads as a quiz) is 404.
    [HttpPost("close")]
    [ProducesResponseType<PollControlView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PollControlView> Close(string id, int slide, QuizActionRequest at) => access.ReadAsync(id, () => rounds.CloseAsync(id, slide, at));

    [HttpPost("time")]
    [ProducesResponseType<PollControlView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PollControlView> AddTime(string id, int slide, QuizTimeRequest at) => access.RunAsync(id, () => rounds.AddTimeAsync(id, slide, at));

    [HttpPost("answer")]
    [ProducesResponseType<PollControlView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PollControlView> ShowAnswer(string id, int slide, QuizActionRequest at) => access.RunAsync(id, () => rounds.ShowAnswerAsync(id, slide, at));

    [HttpPost("replay")]
    [ProducesResponseType<PollControlView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PollControlView> Replay(string id, int slide, QuizActionRequest at) => access.RunAsync(id, () => rounds.ReplayAsync(id, slide, at));

    [HttpPost("again")]
    [ProducesResponseType<PollControlView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PollControlView> Again(string id, int slide, QuizAgainRequest at) => access.RunAsync(id, () => rounds.AgainAsync(id, slide, at));

    [HttpGet("players")]
    [ProducesResponseType<QuizPlayerList>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<QuizPlayerList> Players(string id, int slide) => access.RunAsync(id, () => players.ListAsync(id, slide));

    [HttpPost("players/{player}/rename")]
    [ProducesResponseType<PollControlView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PollControlView> Rename(string id, int slide, string player) => access.RunAsync(id, () => players.RenameAsync(id, slide, player));
}
