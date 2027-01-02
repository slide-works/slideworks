namespace SlideWorks.WebApi.Features.Usage;

// The admin's switch as this process last read it (UsageSwitchReader), put into the configuration as Findings:Enabled:
// the Findings package asks for that key before every count. Off until the row has been read, so a choice is never
// ignored because the database was slow or away. While the switch is on the key has no value here, so a server whose own
// setting turns the counts off stays off.
public sealed class UsageSwitch : ConfigurationProvider, IConfigurationSource
{
    private volatile bool _on;

    public bool On
    {
        get => _on;
        set => _on = value;
    }

    public IConfigurationProvider Build(IConfigurationBuilder builder) => this;

    public override bool TryGet(string key, out string? value)
    {
        value = bool.FalseString;
        return !On && string.Equals(key, UsageSettings.ENABLED_KEY, StringComparison.OrdinalIgnoreCase);
    }
}
