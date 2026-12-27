namespace SlideWorks.WebApi.Realtime.Presenting;

// A move onto a quiz slide from another one, as Presentations saw it before it took the deck's lock. Step is where the quiz
// was left (IQuizResume), or null when it has no run yet or couldn't be read: the move's own step is used then.
internal sealed record QuizEntry(int Slide, int? Step);
