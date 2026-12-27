using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Quiz;

// TODO: answers from the values of quiz.json until QuizGuestViews replaces it.
[RegisterPerRequest(For = typeof(IQuizGuestViews))]
public class StubQuizGuestViews : IQuizGuestViews
{
    public Task<GuestPollView?> GuestAsync(string deckId, Guid sessionId, string guestId, PollActivity activity)
    {
        if (activity.Quiz is null)
        {
            return Task.FromResult<GuestPollView?>(null);
        }
        var guest = new QuizGuest(null, false, false, null, null, null, 0, null, null, null, null, null);
        return Task.FromResult<GuestPollView?>(new GuestPollView(activity, null, null, false, Quiz: guest));
    }
}
