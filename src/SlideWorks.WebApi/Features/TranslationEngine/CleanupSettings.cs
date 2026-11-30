using System.Globalization;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The caption cleanup options, read from Captions:Cleanup when first resolved (environment form Captions__Cleanup__TimeoutMs).
// Program.cs resolves it at startup, so a bad value stops the server with a message naming its key: TimeoutMs below 1, LateMs
// below TimeoutMs, Parallel below 1, a value that is not a number, or an Endpoint that is set but not an absolute http(s) URL.
[RegisterSingleton]
public sealed class CleanupSettings
{
    public CleanupSettings(IConfiguration configuration)
    {
        var section = configuration.GetSection(CleanupOptions.SECTION);
        var endpoint = section[nameof(CleanupOptions.Endpoint)]?.Trim();
        if (string.IsNullOrEmpty(endpoint))
        {
            endpoint = null;
        }
        else if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            throw Invalid(nameof(CleanupOptions.Endpoint), "isn't an absolute http or https URL");
        }

        var modelId = section[nameof(CleanupOptions.ModelId)]?.Trim();
        var timeoutMs = Number(section, nameof(CleanupOptions.TimeoutMs), CleanupOptions.DEFAULT_TIMEOUT_MS);
        var lateMs = Number(section, nameof(CleanupOptions.LateMs), CleanupOptions.DEFAULT_LATE_MS);
        var parallel = Number(section, nameof(CleanupOptions.Parallel), 1);
        if (timeoutMs < 1)
        {
            throw Invalid(nameof(CleanupOptions.TimeoutMs), "must be at least 1");
        }
        if (lateMs < timeoutMs)
        {
            throw Invalid(nameof(CleanupOptions.LateMs), $"must be at least TimeoutMs ({timeoutMs})");
        }
        if (parallel < 1)
        {
            throw Invalid(nameof(CleanupOptions.Parallel), "must be at least 1");
        }

        Options = new CleanupOptions(endpoint, string.IsNullOrEmpty(modelId) ? CleanupOptions.DEFAULT_MODEL_ID : modelId, timeoutMs, lateMs, parallel);
    }

    public CleanupOptions Options { get; }

    private static int Number(IConfigurationSection section, string key, int fallback)
    {
        var text = section[key];
        if (string.IsNullOrWhiteSpace(text))
        {
            return fallback;
        }

        return int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value)
            ? value
            : throw Invalid(key, $"is \"{text}\", which isn't a whole number");
    }

    private static InvalidOperationException Invalid(string key, string problem)
        => new($"{CleanupOptions.SECTION}:{key} {problem}.");
}
