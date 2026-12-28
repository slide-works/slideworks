using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The presenter's quick poll routes (SW-619 C2). Who may call is the poll's rule (PollAccess): 404 for a deck the caller
// can't view, 403 for one they can view but not present. A refused action is 409 { "error": code } (QuickPollRefusals), a
// bad body 400 { "error": words }, an id that isn't this deck's 404.
[Route("api/decks/{id}/quick-polls")]
public class QuickPollsController(PollAccess access, IQuickPolls polls, IQuickPollSaves saves) : ApiControllerBase
{
    [HttpPost]
    [ProducesResponseType<QuickPollView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<QuickPollView> Start(string id, StartQuickPoll start) => access.RunAsync(id, () => polls.StartAsync(id, start));

    [HttpPost("{quick:guid}/close")]
    [ProducesResponseType<QuickPollView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<QuickPollView> Close(string id, Guid quick) => access.RunAsync(id, () => polls.CloseAsync(id, quick));

    [HttpPost("{quick:guid}/reveal")]
    [ProducesResponseType<QuickPollView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<QuickPollView> Reveal(string id, Guid quick) => access.RunAsync(id, () => polls.RevealAsync(id, quick));

    [HttpPost("{quick:guid}/round")]
    [ProducesResponseType<QuickPollView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<QuickPollView> NewRound(string id, Guid quick) => access.RunAsync(id, () => polls.NewRoundAsync(id, quick));

    [HttpPost("{quick:guid}/back")]
    [ProducesResponseType<QuickPollView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<QuickPollView> Back(string id, Guid quick) => access.RunAsync(id, () => polls.BackAsync(id, quick));

    [HttpPost("{quick:guid}/size")]
    [ProducesResponseType<QuickPollView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<QuickPollView> Size(string id, Guid quick, QuickPollSize size) => access.RunAsync(id, () => polls.SizeAsync(id, quick, size));

    [HttpPost("{quick:guid}/save")]
    [ProducesResponseType<QuickPollItem>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<QuickPollItem> Save(string id, Guid quick, SaveQuickPoll save) => access.RunAsync(id, () => saves.SaveAsync(id, quick, save));

    [HttpGet]
    [ProducesResponseType<QuickPollList>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<QuickPollList> List(string id) => access.RunAsync(id, () => saves.ListAsync(id));
}
