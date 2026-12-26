namespace SlideWorks.WebApi.Features.Clock;

// An IRoundDeadlineSource with work that outlives its turn. RoundDeadlines waits for it when the host stops, no longer
// than the host allows.
public interface IDrainedOnStop
{
    // Completes when that work has ended.
    Task DrainAsync();
}
