using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz;

// The standings of a run (C9). Implemented by QuizBoards; a singleton, so each server keeps them by run id, Revision and
// number of players and works them out once however many ask at once. Callers: IQuizViews and IQuizGuestViews, under no
// lock or under the feed's or publisher's, so it only reads.
public interface IQuizBoards
{
    // QuizStandings.Of for the run's counting rounds (closed, the last opened one of each question) and its session's players,
    // best first. It reads the rounds' own LimitMs and Correct (made 0-based for the comparison with a pick) and the run's
    // Scoring, never the slide or its settings. Empty for a run that doesn't exist or a session with no players. It refuses
    // nothing; a failed read throws and isn't kept.
    Task<IReadOnlyList<QuizStanding>> OfAsync(Guid runId);
}
