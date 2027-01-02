namespace SlideWorks.WebApi.Features.Settings;

// Every setting in the ServerSettings table. Each is one choice from an enum of its own: on or off, or on, off and paused.
// A new one is a key here and its enum, with no migration. Keys and enum members are stored by name, so never rename one.
// A setting that takes more than one choice to describe has a table of its own, such as BackupSettings.
public static class ServerSettingKeys
{
    // UsageCounts: whether the server sends usage counts (Features/Usage). On until an admin chooses.
    public const string USAGE_COUNTS = "usage-counts";
}
