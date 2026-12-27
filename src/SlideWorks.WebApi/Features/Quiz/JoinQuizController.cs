using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.Quiz;

// A guest's quiz name routes (C8). Anonymous, with the poll's checks (GuestQuizNames). Suggestions are English in every
// language (D20), so the language route changes nothing in a body. A name's answer is sent to the poll's route.
[Route("api/join/{code}/quiz")]
[Route("{lang:uiLanguage}/api/join/{code}/quiz")]
[AllowAnonymous]
public class JoinQuizController(GuestQuizNames names) : ApiControllerBase
{
    private const int MAX_BODY_BYTES = 1024;

    [HttpPut("name")]
    [RequestBodyLimit(MAX_BODY_BYTES)]
    [ProducesResponseType<QuizName>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<QuizNameTaken>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status413PayloadTooLarge)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> SetName(string code, QuizNameRequest request)
        => QuizNameResults.ToActionResult(await names.SetNameAsync(code, GuestCookie.From(Request), request.Name, HttpContext.Connection.RemoteIpAddress));

    [HttpGet("suggestion")]
    [ProducesResponseType<QuizName>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<QuizName> Suggestion(string code)
        => new(await names.SuggestAsync(code, GuestCookie.From(Request), HttpContext.Connection.RemoteIpAddress));
}
