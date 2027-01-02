using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// A round's typed answers, page by page (K4). It checks no access. A round that isn't of this deck, or isn't texts, is
// NotFoundException("Answers not found").
public interface ITalkAnswers
{
    Task<AnswerPage> PageAsync(string deckId, Guid round, int after, int take, CancellationToken ct);
}
