namespace SlideWorks.WebApi.Features.Quiz;

// Marks that a quiz slide's presenter view is out of date (C10): a new name, a rename, a corrected answer. Implemented by
// QuizChanges; a singleton. Callers: IQuizPlayers and quiz edits, after their commit, under any lock or none.
public interface IQuizChanges
{
    // Returns at once: it neither reads, writes nor publishes, and never throws. The poll's half-second pump publishes the
    // slide. A slide that isn't a quiz is marked all the same and publishes what its poll path gives.
    void Changed(string deckId, int slide);
}
