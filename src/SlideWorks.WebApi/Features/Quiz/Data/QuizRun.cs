using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz.Data;

// One playing of a quiz slide in one audience session (C5). The highest Number is the current one. Step is the last step
// shown. Revision goes up on every change that can move a point, a place or a name. Runs are never deleted.
public class QuizRun
{
    public Guid Id { get; set; }

    public Guid SlideId { get; set; }

    public Guid SessionId { get; set; }

    public int Number { get; set; }

    public int Step { get; set; }

    public QuizScoringMode Scoring { get; set; }

    public int Revision { get; set; }

    public DateTimeOffset StartedAt { get; set; }
}
