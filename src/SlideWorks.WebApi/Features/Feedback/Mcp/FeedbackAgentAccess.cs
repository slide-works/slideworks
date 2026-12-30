using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Feedback.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Feedback.Mcp;

// What an agent may do with a deck's feedback (SW-2070, D13/D14 on SW-2084): read every comment and answer it. It
// needs edit access to the deck, not CanCommentAsync, because that gate is person-only (false for ActorKind.Agent) and
// an agent acts for its owner, never as a named viewer; a deck the caller can't edit is 404 "Deck not found". Every
// check comes before IFeedbackReader/IFeedbackCommands is called, the same shape as QaAgentAccess/PollAgentAccess/
// TranslationsAgentAccess. Per request.
[RegisterPerRequest]
public sealed class FeedbackAgentAccess(IFeedbackReader reader, IFeedbackCommands commands, IDeckAccess access, ICurrentActor actor)
{
    // Every comment, whatever its status: answer_feedback needs it to say why it refuses one. get_feedback gives the agent
    // only the approved ones (AgentFeedbackView).
    public Task<DeckFeedbackView> GetAsync(string deckId) => RunAsync(deckId, () => reader.GetForAgentAsync(deckId));

    public Task<DeckFeedbackView> AnswerAsync(string deckId, Guid commentId, string reply, bool resolve)
        => RunAsync(deckId, () => commands.AnswerAsync(deckId, commentId, reply, resolve));

    private async Task<DeckFeedbackView> RunAsync(string deckId, Func<Task<DeckFeedbackView>> action)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        return await action();
    }
}
