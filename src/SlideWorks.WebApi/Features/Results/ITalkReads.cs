namespace SlideWorks.WebApi.Features.Results;

// Records that an ended talk's results were first read, never by whom (K6).
public interface ITalkReads
{
    Task MarkAsync(Guid talk, CancellationToken ct);
}
