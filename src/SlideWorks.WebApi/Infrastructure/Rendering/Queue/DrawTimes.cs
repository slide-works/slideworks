namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// The queue's times, one injected record so tests use short ones. A claim holds a row for Hold and is renewed every
// Renew; waiters and idle workers look every Look; a node whose browser failed claims only rows that have waited
// LastResort, for Pause.
public sealed record DrawTimes(TimeSpan Hold, TimeSpan Renew, TimeSpan Look, TimeSpan LastResort, TimeSpan Pause)
{
    public static readonly DrawTimes DEFAULT = new(
        TimeSpan.FromSeconds(30),
        TimeSpan.FromSeconds(10),
        TimeSpan.FromSeconds(1),
        TimeSpan.FromSeconds(5),
        TimeSpan.FromSeconds(60));
}
