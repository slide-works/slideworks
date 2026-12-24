using System.Globalization;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TeamDirectory;

// The settings of a deployment's own team directory (C1), read once. StartupChecks refuses on Problem before anything
// resolves this, so the constructor only ever sees settings it can read. SLIDEWORKS_DIRECTORY_SYNC_MAX_DELETE_PERCENT
// belongs to the sync tool and is not read here.
[RegisterSingleton(Concrete = true)]
public sealed class DirectorySettings
{
    public const string PORT = "SLIDEWORKS_DIRECTORY_PORT";

    public const string NAME = "SLIDEWORKS_DIRECTORY_NAME";

    public const string SYNC_COMMAND = "SLIDEWORKS_DIRECTORY_SYNC_COMMAND";

    public const string SYNC_SCHEDULE = "SLIDEWORKS_DIRECTORY_SYNC_SCHEDULE";

    public const string SYNC_TIMEOUT_MINUTES = "SLIDEWORKS_DIRECTORY_SYNC_TIMEOUT_MINUTES";

    public const string DEFAULT_NAME = "Team directory";

    public const string DEFAULT_SCHEDULE = "06:00,18:00";

    public const int DEFAULT_TIMEOUT_MINUTES = 10;

    public const int NAME_MAX = 40;

    private const int PORT_MAX = 65535;

    private const int TIMEOUT_MAX_MINUTES = 120;

    public DirectorySettings(IConfiguration configuration)
    {
        if (Problem(configuration) is { } problem)
        {
            throw new InvalidOperationException(problem);
        }
        Port = Value(configuration, PORT) is { } port ? Number(port) : null;
        Name = Value(configuration, NAME) ?? DEFAULT_NAME;
        SyncCommand = Value(configuration, SYNC_COMMAND);
        Schedule = Times(Value(configuration, SYNC_SCHEDULE) ?? DEFAULT_SCHEDULE);
        SyncTimeout = TimeSpan.FromMinutes(Value(configuration, SYNC_TIMEOUT_MINUTES) is { } minutes ? Number(minutes)!.Value : DEFAULT_TIMEOUT_MINUTES);
    }

    // The local port the sync talks to; null turns the directory off.
    public int? Port { get; }

    public bool On => Port is not null;

    public string Name { get; }

    public string? SyncCommand { get; }

    // Times of day in UTC, earliest first, each once.
    public IReadOnlyList<TimeOnly> Schedule { get; }

    public TimeSpan SyncTimeout { get; }

    // Why the server must not start, naming the setting, or null when the settings can be used.
    public static string? Problem(IConfiguration configuration)
    {
        if (Value(configuration, PORT) is { } port && Number(port) is not (>= 1 and <= PORT_MAX))
        {
            return $"{PORT} must be a port number from 1 to {PORT_MAX}.";
        }
        if (Value(configuration, NAME) is { Length: > NAME_MAX })
        {
            return $"{NAME} can be up to {NAME_MAX} characters.";
        }
        if (Value(configuration, SYNC_SCHEDULE) is { } schedule && Times(schedule).Count == 0)
        {
            return $"{SYNC_SCHEDULE} must be times of day in UTC as HH:mm, separated by commas, such as {DEFAULT_SCHEDULE}.";
        }
        if (Value(configuration, SYNC_TIMEOUT_MINUTES) is { } minutes && Number(minutes) is not (>= 1 and <= TIMEOUT_MAX_MINUTES))
        {
            return $"{SYNC_TIMEOUT_MINUTES} must be a number of minutes from 1 to {TIMEOUT_MAX_MINUTES}.";
        }
        if (Value(configuration, SYNC_COMMAND) is not null && Value(configuration, PORT) is null)
        {
            return $"{SYNC_COMMAND} needs {PORT}: the sync reaches SlideWorks on that port.";
        }
        return null;
    }

    private static string? Value(IConfiguration configuration, string key)
        => configuration[key]?.Trim() is { Length: > 0 } value ? value : null;

    private static int? Number(string value)
        => int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var number) ? number : null;

    // Empty when any entry is not HH:mm; a schedule that can be read has at least one.
    private static IReadOnlyList<TimeOnly> Times(string schedule)
    {
        var times = new List<TimeOnly>();
        foreach (var entry in schedule.Split(',', StringSplitOptions.TrimEntries))
        {
            if (!TimeOnly.TryParseExact(entry, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var time))
            {
                return [];
            }
            times.Add(time);
        }
        return [.. times.Distinct().Order()];
    }
}
