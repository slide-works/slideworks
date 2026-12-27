namespace SlideWorks.WebApi.Features.Clock;

// A round waiting for the clock, and when its moment is. A source's query projects its rows to this with a member
// initialiser, so the database can still filter and order by At.
public sealed class DueRound
{
    public Guid Id { get; init; }

    public DateTimeOffset? At { get; init; }
}
