using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Render.Print;

// One quiz slide's final leaderboard in the last talk (deck-print.json "quizzes", C14): its first ten rows, best first, and
// how many players More follow them. Accuracy scoring prints the times too.
public record PrintQuiz(int Slide, QuizScoringMode Scoring, IReadOnlyList<QuizPlace> Rows, int More);
