using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Quiz;

// TODO: answers from the values of quiz.json until QuizPlayers replaces it.
[RegisterPerRequest(For = typeof(IQuizPlayers))]
public class StubQuizPlayers(IQuizViews views, TimeProvider clock) : IQuizPlayers
{
    private const string SUGGESTION = "Calm Badger";

    public Task<QuizNameResult> SetNameAsync(string deckId, Guid sessionId, string guestId, string? name)
        => Task.FromResult<QuizNameResult>(new QuizNameResult.Accepted("Ploy"));

    public Task<string> SuggestAsync(Guid sessionId, string guestId) => Task.FromResult(SUGGESTION);

    public Task<QuizPlayer> EnsureAsync(Guid sessionId, string guestId, int? question) => Task.FromResult(new QuizPlayer
    {
        Id = Guid.NewGuid(),
        SessionId = sessionId,
        GuestId = guestId,
        Name = SUGGESTION,
        NameKey = "calm badger",
        Assigned = true,
        FromQuestion = question,
        CreatedAt = clock.GetUtcNow(),
    });

    public Task<QuizPlayerList> ListAsync(string deckId, int slide)
        => Task.FromResult(new QuizPlayerList([new QuizPlayerName("5d0e1a74-2c9b-4f3e-8b6a-7f1c2d9e4a10", "Ploy")], 0));

    public async Task<PollControlView> RenameAsync(string deckId, int slide, string player)
        => await views.ControlAsync(deckId, slide) ?? throw new NotFoundException("Quiz not found");
}
