using Agoda.IoC.Core;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Quiz;

// TODO: a quiz's start screen, from the values of quiz.json, until QuizViews replaces it.
[RegisterPerRequest(For = typeof(IQuizViews))]
public class StubQuizViews(IQuizSlides quizzes, TimeProvider clock) : IQuizViews
{
    private const string RUN = "3a8f5c1e-9b2d-4e7a-a6c4-0d1f8b2e5a93";

    public async Task<PollControlView?> ControlAsync(string deckId, int slide)
    {
        if (await quizzes.FindAsync(deckId, slide) is not { } quiz)
        {
            return null;
        }
        var control = new QuizControl(RUN, QuizStage.Start, 0, quiz.Settings.Scoring, quiz.Settings.Limit, quiz.Content.Questions.Count,
            null, null, null, null, clock.GetUtcNow().ToUnixTimeMilliseconds(), 0, 0, 0, [], null, null, null, null, 0, null, "Sam Rivera");
        return new PollControlView(1, slide, null, 1, PollPhase.Draft, PollSettings.Default, "", [], 0, 0, [], false, false, false, [], Quiz: control);
    }

    public async Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide, string? language)
    {
        if (await quizzes.FindAsync(deckId, slide) is not { } quiz)
        {
            return null;
        }
        var activity = new QuizActivity(RUN, QuizStage.Start, quiz.Settings.Scoring, quiz.Settings.Limit, quiz.Content.Questions.Count,
            null, null, null, null, 0, clock.GetUtcNow().ToUnixTimeMilliseconds());
        return new PollActivity(null, 1, PollPhase.Draft, "", [], PollPick.One, null, PollResults.AfterClose, false, null, Quiz: activity);
    }

    public Task<AudienceSlide> SlotsForGuestsAsync(string deckId, AudienceSlide current) => Task.FromResult(current);
}
