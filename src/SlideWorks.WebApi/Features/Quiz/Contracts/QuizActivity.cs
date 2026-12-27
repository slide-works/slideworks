using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The "quiz" of a PollActivity (quiz.json, C10): what everyone in the room may know about the quiz on screen. Run is the
// run's id. Limit is in seconds. Of is the number of questions. Question (1-based),
// Kind ("pick" or "true-false") and Phase are null outside the question stage. OpensInMs is there only while ready and
// counts from Now, so whoever restamps Now takes the same time off OpensInMs. Revealed is the number of winners' places
// shown, 0 to 3. Now is the moment of sending in Unix milliseconds by the server's clock.
public sealed record QuizActivity(
    string Run,
    QuizStage Stage,
    QuizScoringMode Scoring,
    int Limit,
    int Of,
    int? Question,
    string? Kind,
    QuizPhase? Phase,
    int? OpensInMs,
    int Revealed,
    long Now);
