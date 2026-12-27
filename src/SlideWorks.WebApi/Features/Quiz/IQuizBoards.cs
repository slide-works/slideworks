using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz;

// The standings of a run (C9). Implemented by QuizBoards; a singleton, so each server keeps them by run id, Revision and
// number of players and works them out once however many ask at once. Callers: IQuizViews and IQuizGuestViews, under no
// lock or under the feed's or publisher's, so it only reads.
public interface IQuizBoards
{
    // QuizStandings.Of for the run's counting rounds and its session's players, best first, both made by QuizCounting. A
    // question's counting round is its last opened one, once closed: after a replay the old round counts until the new one
    // opens, and that opening raises Revision (IQuizRounds), so what is kept goes stale then. It reads the rounds' own
    // LimitMs and Correct and the run's Scoring, never the slide or its settings. Empty for a run that doesn't exist or a session with no players. It refuses
    // nothing; a failed read throws and isn't kept.
    Task<IReadOnlyList<QuizStanding>> OfAsync(Guid runId);
}
