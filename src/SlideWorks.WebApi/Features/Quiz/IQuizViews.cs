using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Quiz;

// What the presenter, the big screen and the room are sent of a quiz (C10). Implemented by QuizViews; per request. It only
// reads, never publishes and takes no lock, because its callers hold the feed's or the publisher's: the feed, the
// publisher, the poll's readers (PollReader.ControlAsync, AudienceActivity), GuestViews, the hub's JoinAudience and
// SetLanguage, and IQuizRounds and IQuizPlayers for their return values. It refuses nothing.
public interface IQuizViews
{
    // The presenter's view, with Quiz set. Each call stamps a new Seq from the ILiveSeq poll scope, taken before the first
    // read as PollReader.ControlAsync does, so callers send it as it is. Quiz.Presenter is the name phones show for the
    // presenter (the deck owner's Name, as GuestViews reads it); it never goes to the poll's own fields. Null when the slide isn't a quiz (IQuizSlides.FindAsync is null), and the poll's
    // path then goes on as before. A quiz with no live session or no run yet is a draft view whose Quiz is null.
    Task<PollControlView?> ControlAsync(string deckId, int slide);

    // The room's activity for the quiz on that slide in the session, in the language (null is the primary one), with Quiz
    // set and its Now, OpensInMs and Clock as of this call (a sender that keeps it restamps all three with
    // ActivityClocks.Restamp). It follows the run: its question and phase are the run's Step's. Null when the slide isn't a
    // quiz or has no run in the session.
    Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide, string? language);

    // The slide on screen as a phone may have it, from the slide after its language merge. A quiz layout's slots come back
    // with every question but the current one as { question: "", options: [] } and the current one's options empty until it
    // opens; kind, leaderboard and the count stay. With no live session, no run, or settings that can't be read, every
    // question is blanked: it goes by the slots, not by FindAsync, so a broken setting never sends a question early. Any
    // other layout, and a template's own quiz layout without questions, comes back unchanged.
    //
    // The current question is that of the step being sent (current.Step, by QuizSteps.Of), not of the run's Step, and none on
    // a start, board or winners step. Between a move and the arrival's commit the two differ, and a phone gets only what both
    // allow: the text only when current.Step and the run's Step are on the same question, and the options only when the run
    // has also opened it. So every question is blank in that moment, until the refresh after the commit.
    Task<AudienceSlide> SlotsForGuestsAsync(string deckId, AudienceSlide current);
}
