namespace SlideWorks.WebApi.Features.Clock;

// What a service calls after it opens a round with a limit, adds time to one or closes one, so the next deadline is
// looked up again at once. Call it after the commit.
public interface IRoundDeadlines
{
    void Changed();
}
