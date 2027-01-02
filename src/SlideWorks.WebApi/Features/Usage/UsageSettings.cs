using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Usage;

// Whether this server sends feature counts, and where. Two things can turn them off: the server's own setting
// Findings:Enabled, and the admin's switch, which reaches the same key through UsageSwitch. The browser's counts follow
// both, as the Findings package does for the agents' ones.
[RegisterSingleton]
public class UsageSettings(IConfiguration configuration)
{
    // The app's name in Findings, the same in the web app (src/SlideWorks.Client/src/usage/usage.ts).
    public const string APP = "SlideWorks";
    public const string ENABLED_KEY = "Findings:Enabled";
    public const string COLLECTOR_KEY = "Findings:Collector";

    private const string DEFAULT_COLLECTOR = "https://shiplean.app/v1/findings";

    public bool Enabled => IsOn(configuration[ENABLED_KEY]);

    // True when the server's own setting turns the counts off, whatever the admin chose.
    public bool LockedOff => !IsOn(((IConfigurationRoot)configuration).Providers
        .Where(provider => provider is not UsageSwitch)
        .Reverse()
        .Select(provider => provider.TryGet(ENABLED_KEY, out var value) ? value : null)
        .FirstOrDefault(value => value != null));

    public string Collector => configuration[COLLECTOR_KEY] is { } address && !string.IsNullOrWhiteSpace(address) ? address.Trim() : DEFAULT_COLLECTOR;

    // As the Findings package reads it: unset is on, and a value that isn't true or false is off.
    private static bool IsOn(string? value) => string.IsNullOrWhiteSpace(value) || (bool.TryParse(value, out var on) && on);
}
