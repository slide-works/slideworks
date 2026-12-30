using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Feedback.Views;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Feedback;

// Feedback on a deck's slides (SW-2070): one shared read for the deck page's author panel and the player's viewer
// panel, gated on CanCommentAsync; writes gated on CanCommentAsync or CanEditAsync (approve/reject only). Every gate
// failing, or an unknown/wrong-deck commentId, answers 404, never 403.
[Route("api/decks/{id}/feedback")]
public class FeedbackController(IFeedbackReader reader, IFeedbackCommands commands) : ApiControllerBase
{
    private const string COMMENT = "{commentId:guid}";

    [HttpGet]
    [ProducesResponseType<DeckFeedbackView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFeedbackView> Get(string id) => reader.GetAsync(id);

    [HttpPost]
    [ProducesResponseType<DeckFeedbackView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFeedbackView> Post(string id, CreateFeedbackRequest body) => commands.CreateAsync(id, body.Slide, body.Body ?? "");

    [HttpPost(COMMENT + "/reply")]
    [ProducesResponseType<DeckFeedbackView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFeedbackView> Reply(string id, Guid commentId, ReplyRequest body) => commands.ReplyAsync(id, commentId, body.Body ?? "");

    [HttpPost(COMMENT + "/approve")]
    [ProducesResponseType<DeckFeedbackView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFeedbackView> Approve(string id, Guid commentId) => commands.ApproveAsync(id, commentId);

    [HttpPost(COMMENT + "/reject")]
    [ProducesResponseType<DeckFeedbackView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFeedbackView> Reject(string id, Guid commentId, RejectRequest? body) => commands.RejectAsync(id, commentId, body?.Reason);

    [HttpPost(COMMENT + "/reopen")]
    [ProducesResponseType<DeckFeedbackView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckFeedbackView> Reopen(string id, Guid commentId) => commands.ReopenAsync(id, commentId);
}
