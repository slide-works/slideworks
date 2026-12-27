using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.Quiz;

// One guest's own view of a quiz (C10, GuestPollView.quiz). Implemented by QuizGuestViews; per request. Caller:
// GuestPollViews, once it has seated the guest and read the activity (from IQuizViews.ActivityAsync by way of
// AudienceActivity). No lock. It refuses nothing.
public interface IQuizGuestViews
{
    // The view around that activity: the activity, Mine (with ElapsedMs) for the round on screen, a null Tally, and Quiz.
    // Null when the activity has no Quiz, which is a slide that isn't a quiz; the poll's path then goes on. Past the start
    // screen a guest with no name is given one (IQuizPlayers.EnsureAsync), which is its only write. GuestPollViews.ViewAsync restamps the
    // activity's clock and quiz times (ActivityClocks) just before sending.
    Task<GuestPollView?> GuestAsync(string deckId, Guid sessionId, string guestId, PollActivity activity);
}
