namespace SlideWorks.WebApi.Features.Settings.Data;

// One simple setting of the whole server, under its key (ServerSettingKeys). Made when an admin first chooses,
// changed in place after and never deleted: no row means nobody has chosen, and the setting's own default holds. Only
// ServerSettings writes it.
public class ServerSettingRow
{
    public const int KEY_LENGTH = 100;
    public const int VALUE_LENGTH = 100;

    public string Key { get; set; } = "";

    // The name of a member of the setting's own enum, such as On.
    public string Value { get; set; } = "";

    // UTC.
    public DateTimeOffset ChangedAt { get; set; }

    public Guid? ChangedByUserId { get; set; }
}
