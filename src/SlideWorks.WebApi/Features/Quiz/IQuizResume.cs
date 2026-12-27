namespace SlideWorks.WebApi.Features.Quiz;

// Where coming back to a quiz lands (C7). Implemented by QuizResume; per request. Caller: Presentations.UpdateAsync, when a
// move changes to a quiz slide, before the presentation's lock.
public interface IQuizResume
{
    // The Step of the current run of the quiz on that slide in the live session, as stored (the caller keeps it within the
    // slide's steps), and 0, the start screen, while the session has no run of it. Null when the deck isn't live or the slide
    // isn't a quiz (IQuizSlides.FindAsync is null). It only reads and takes no lock. It refuses nothing; a failed read throws, and the caller logs it and uses the
    // step it was sent.
    Task<int?> StepAsync(string deckId, int slide);
}
