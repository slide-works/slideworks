using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Quiz;

// TODO: answers from the values of quiz.json until QuizRounds replaces it.
[RegisterPerRequest(For = typeof(IQuizRounds))]
public class StubQuizRounds(IQuizSlides quizzes, IQuizViews views) : IQuizRounds
{
    private const string NOT_A_QUIZ = "Quiz not found";

    public Task<PollControlView> StartAsync(string deckId, int slide, QuizActionRequest at) => ViewAsync(deckId, slide);

    public async Task<PollControlView?> CloseAsync(string deckId, int slide, QuizActionRequest at) => await ViewAsync(deckId, slide);

    public Task<PollControlView> AddTimeAsync(string deckId, int slide, QuizTimeRequest at)
        => at.Seconds == 10 ? ViewAsync(deckId, slide) : throw new BadRequestException("seconds: must be 10");

    public Task<PollControlView> ShowAnswerAsync(string deckId, int slide, QuizActionRequest at) => ViewAsync(deckId, slide);

    public Task<PollControlView> ReplayAsync(string deckId, int slide, QuizActionRequest at) => ViewAsync(deckId, slide);

    public Task<PollControlView> AgainAsync(string deckId, int slide, QuizAgainRequest at) => ViewAsync(deckId, slide);

    public Task ArriveAsync(string deckId, int slide, int step, Func<Task<bool>>? isCurrent = null) => Task.CompletedTask;

    public Task<bool> OpenDueAsync(Guid roundId) => Task.FromResult(false);

    public Task<bool> CloseDueAsync(Guid roundId) => Task.FromResult(false);

    public Task AnnounceAsync(Guid roundId) => Task.CompletedTask;

    public Task EndSessionAsync(string deckId, Guid sessionId) => Task.CompletedTask;

    private async Task<PollControlView> ViewAsync(string deckId, int slide)
        => await quizzes.FindAsync(deckId, slide) is null || await views.ControlAsync(deckId, slide) is not { } view
            ? throw new NotFoundException(NOT_A_QUIZ)
            : view;
}
