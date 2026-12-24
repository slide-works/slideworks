namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// When a scheduled sync is due. The schedule is times of day in UTC, earliest first, at least one (DirectorySettings).
public static class SyncDue
{
    // Due when a schedule time has passed since the newest scheduled run started, or there has been none. However many
    // times passed, that is one run.
    public static bool IsDue(DateTimeOffset now, IReadOnlyList<TimeOnly> schedule, DateTimeOffset? newestScheduledStart)
        => newestScheduledStart is not { } start || LatestPassed(now, schedule) > start;

    // The first schedule time after now.
    public static DateTimeOffset Next(DateTimeOffset now, IReadOnlyList<TimeOnly> schedule)
    {
        var (today, time) = Split(now);
        var later = schedule.Where(t => t > time).ToList();
        return later.Count > 0 ? At(today, later[0]) : At(today.AddDays(1), schedule[0]);
    }

    // The newest schedule time that is now or earlier.
    private static DateTimeOffset LatestPassed(DateTimeOffset now, IReadOnlyList<TimeOnly> schedule)
    {
        var (today, time) = Split(now);
        var passed = schedule.Where(t => t <= time).ToList();
        return passed.Count > 0 ? At(today, passed[^1]) : At(today.AddDays(-1), schedule[^1]);
    }

    private static (DateOnly Day, TimeOnly Time) Split(DateTimeOffset now)
        => (DateOnly.FromDateTime(now.UtcDateTime), TimeOnly.FromDateTime(now.UtcDateTime));

    private static DateTimeOffset At(DateOnly day, TimeOnly time) => new(day.ToDateTime(time), TimeSpan.Zero);
}
