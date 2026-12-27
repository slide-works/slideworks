namespace SlideWorks.Core.Polls.Quiz;

// One question of a quiz slide (C4). A true-false question has two options without text, True then False: they are words of
// the app, in the reader's language. Leaderboard says the leaderboard is shown after this question.
public sealed record QuizQuestion(string Question, QuizQuestionKind Kind, IReadOnlyList<string> Options, bool Leaderboard);
