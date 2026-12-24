using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Previews.Data;

// One row of the drawing queue (Postgres only). Id is the queue's order. Every time is the database's clock, because
// nodes' clocks differ.
public class DrawJob
{
    public long Id { get; set; }

    public DrawLane Lane { get; set; }

    // A DrawWork as JSON.
    public required string WorkJson { get; set; }

    public DrawState State { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset WaitingSince { get; set; }

    public DateTimeOffset Deadline { get; set; }

    public Guid? LeaseId { get; set; }

    public DateTimeOffset? LeaseUntil { get; set; }

    public int Attempts { get; set; }

    public bool HandedBack { get; set; }

    public string? ResultKey { get; set; }

    public string? ResultJson { get; set; }

    public DrawErrorKind? ErrorKind { get; set; }

    public string? Error { get; set; }
}
