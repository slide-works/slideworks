using SlideWorks.WebApi.Features.QuickPolls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The presenter's actions on quick polls (C2, C5). The caller has already checked that the person may present the deck.
// Each answers with the view after the change; a refusal is a BadRequestException (400, with C2's words), a
// ConflictException (409, a QuickPollRefusals code) or a NotFoundException (404) and writes and publishes nothing.
public interface IQuickPolls
{
    Task<QuickPollView> StartAsync(string deckId, StartQuickPoll start);

    Task<QuickPollView> CloseAsync(string deckId, Guid quickId);

    Task<QuickPollView> RevealAsync(string deckId, Guid quickId);

    Task<QuickPollView> NewRoundAsync(string deckId, Guid quickId);

    Task<QuickPollView> BackAsync(string deckId, Guid quickId);

    Task<QuickPollView> SizeAsync(string deckId, Guid quickId, QuickPollSize size);
}
