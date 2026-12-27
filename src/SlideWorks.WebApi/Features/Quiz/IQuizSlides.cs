namespace SlideWorks.WebApi.Features.Quiz;

// Whether a slide is a quiz (C4, C5): the one question every quiz path asks first.
public interface IQuizSlides
{
    // The deck's live slide at a 1-based number as a quiz, or null when its layout isn't quiz, it has no quiz settings row (a
    // template's own layout of that name), or its settings can't be read. The null settings are logged, never thrown.
    Task<QuizSlide?> FindAsync(string deckId, int slide);
}
