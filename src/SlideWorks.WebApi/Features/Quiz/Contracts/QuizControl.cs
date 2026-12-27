using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The "quiz" of a PollControlView (quiz.json, C10): for the presenter and the big screen, which drops what the room may
// not see yet. Run to Now are QuizActivity's, and Step is the quiz slide's step. Ready is the players with a name, Joined
// the guests in the session and Playing the players in the run. Wall is the newest 21 names, newest first. Correct
// (1-based) is there on every phase of a question, and GotRight once it has opened. Board is there on a board step and
// Podium on a winners step where somebody scored. Lead is the points between first and second, null with fewer than two
// players. Presenter is the presenter's name as phones show it.
public sealed record QuizControl(
    string Run,
    QuizStage Stage,
    int Step,
    QuizScoringMode Scoring,
    int Limit,
    int Of,
    int? Question,
    string? Kind,
    QuizPhase? Phase,
    int? OpensInMs,
    long Now,
    int Ready,
    int Joined,
    int Playing,
    IReadOnlyList<string> Wall,
    int? Correct,
    int? GotRight,
    QuizBoard? Board,
    QuizPodiumView? Podium,
    int Revealed,
    int? Lead,
    string Presenter);
