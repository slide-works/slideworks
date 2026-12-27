using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Quiz;

// What the presenter, the big screen and the room are sent of a quiz (C10). Implemented by QuizViews; per request. It only
// reads, never publishes and takes no lock, because its callers hold the feed's or the publisher's: the feed, the
// publisher, the poll's readers (PollReader.ControlAsync, AudienceActivity), GuestViews, the hub's JoinAudience and
// SetLanguage, and IQuizRounds and IQuizPlayers for their return values. It refuses nothing.
public interface IQuizViews
{
    // The presenter's view, with Quiz set. Null when the slide isn't a quiz (IQuizSlides.FindAsync is null), and the poll's
    // path then goes on as before. A quiz with no live session or no run yet is a draft view whose Quiz is null.
    Task<PollControlView?> ControlAsync(string deckId, int slide);

    // The room's activity for the quiz on that slide in the session, in the language (null is the primary one), with Quiz
    // set and its Now, OpensInMs and Clock as of this call (a sender that keeps it restamps all three). Null when the slide
    // isn't a quiz or has no run in the session.
    Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide, string? language);

    // The slide on screen as a phone may have it, from the slide after its language merge. A quiz layout's slots come back
    // with every question but the current one as { question: "", options: [] } and the current one's options empty until it
    // opens; kind, leaderboard and the count stay. With no live session, no run, or settings that can't be read, every
    // question is blanked: it goes by the slots, not by FindAsync, so a broken setting never sends a question early. Any
    // other layout, and a template's own quiz layout without questions, comes back unchanged.
    Task<AudienceSlide> SlotsForGuestsAsync(string deckId, AudienceSlide current);
}
