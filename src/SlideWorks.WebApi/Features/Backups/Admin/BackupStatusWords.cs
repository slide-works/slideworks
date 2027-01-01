using System.Globalization;
using ShipLean.Backups;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Backups;

// The sentences that say how backups stand, for the page and for anything else that reports on them.
public static class BackupStatusWords
{
    public const string STOPPED = "The backup stopped before it finished.";

    private const string NOT_SET_UP = "Nothing is backed up yet. Choose a destination and a passphrase, then save.";

    private const string LOCKED = "SlideWorks can't read the saved passphrase, because its sign-in keys have changed.";

    private const string NO_BACKUP_UNTIL_THEN = "No backup runs until then.";

    private static readonly TimeSpan UNTIL_LIMIT = TimeSpan.FromHours(24);

    public static string NotSetUp() => NOT_SET_UP;

    public static string Locked(bool hasSecretKey) => hasSecretKey
        ? $"{LOCKED} Type the passphrase and the secret key again and save. {NO_BACKUP_UNTIL_THEN}"
        : $"{LOCKED} Type it again and save. {NO_BACKUP_UNTIL_THEN}";

    public static string Running(IDisplayDates dates, DateTimeOffset startedAt, string? by) =>
        by is null ? $"Started {Ago(dates, startedAt)}." : $"Started {Ago(dates, startedAt)} by {by}.";

    public static string Failing(IDisplayDates dates, string message, DateTimeOffset? lastSuccess) =>
        Join(message, LastSuccess(dates, lastSuccess));

    public static string Overdue(IDisplayDates dates, DateTimeOffset? lastSuccess) =>
        Join("A scheduled backup did not run.", LastSuccess(dates, lastSuccess));

    public static string NeverRun(IDisplayDates dates, bool enabled, DateTimeOffset? next, DateTimeOffset now)
    {
        if (!enabled)
        {
            return "The schedule is off. Nothing is backed up until you press Back up now.";
        }

        return next is { } at ? $"First backup {Next(dates, at, now)}, or back up now." : string.Empty;
    }

    public static string Ok(
        IDisplayDates dates, bool enabled, DateTimeOffset lastSuccess, int missing, DateTimeOffset? next, DateTimeOffset now)
    {
        var without = missing switch
        {
            0 => string.Empty,
            1 => ", with 1 uploaded file missing",
            _ => string.Create(CultureInfo.InvariantCulture, $", with {missing} uploaded files missing"),
        };
        var last = $"Last backup {Ago(dates, lastSuccess)}{without}.";
        if (!enabled)
        {
            return Join(last, "The schedule is off.");
        }

        return Join(last, next is { } at ? $"Next one {Next(dates, at, now)}." : null);
    }

    // How long ago, as it reads inside a sentence: "yesterday".
    public static string Ago(IDisplayDates dates, DateTimeOffset at)
    {
        var ago = dates.Ago(at);
        return char.ToLowerInvariant(ago[0]) + ago[1..];
    }

    // A time still to come: "today at 14:20" within a day, else the date and time.
    public static string Next(IDisplayDates dates, DateTimeOffset at, DateTimeOffset now) =>
        at - now < UNTIL_LIMIT ? dates.Until(at) : dates.Format(at);

    // How long a run took: "12 s", "3 min", "1 h 5 min".
    public static string Took(TimeSpan time)
    {
        if (time < TimeSpan.FromMinutes(1))
        {
            return string.Create(CultureInfo.InvariantCulture, $"{Math.Max(0, (int)time.TotalSeconds)} s");
        }

        if (time < TimeSpan.FromHours(1))
        {
            return string.Create(CultureInfo.InvariantCulture, $"{time.Minutes} min");
        }

        var hours = (int)time.TotalHours;
        return time.Minutes == 0
            ? string.Create(CultureInfo.InvariantCulture, $"{hours} h")
            : string.Create(CultureInfo.InvariantCulture, $"{hours} h {time.Minutes} min");
    }

    public static BackupFilesView Files(BackupFilesPlace place) => place switch
    {
        BackupFilesPlace.Archive => new(true, "Each backup holds the database, the sign-in keys and every uploaded file."),
        BackupFilesPlace.Database => new(true, "Uploaded files are in the same database, so every backup has them."),
        BackupFilesPlace.S3 => new(false, "Uploaded files are in S3 and are not in these backups. Turn on versioning for that bucket."),
        _ => throw new ArgumentOutOfRangeException(nameof(place), place, null),
    };

    private static string? LastSuccess(IDisplayDates dates, DateTimeOffset? at) =>
        at is { } success ? $"Last success {Ago(dates, success)}." : null;

    private static string Join(string first, string? second) => second is null ? first : $"{first} {second}";
}
