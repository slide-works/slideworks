using System.Globalization;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// How often the line still being spoken is translated for guests reading another language and for a big screen in another
// language (SW-1354), read from Captions:PartialTranslation:IntervalMs when first resolved (environment form
// Captions__PartialTranslation__IntervalMs). 0 turns it off: those readers then get finals only. Program.cs resolves it at
// startup, so a bad value stops the server with a message naming its key.
[RegisterSingleton]
public sealed class PartialTranslationSettings
{
    public const string SECTION = "Captions:PartialTranslation";

    public const int DEFAULT_INTERVAL_MS = 1500;

    public PartialTranslationSettings(IConfiguration configuration)
    {
        var text = configuration.GetSection(SECTION)[nameof(IntervalMs)];
        if (string.IsNullOrWhiteSpace(text))
        {
            IntervalMs = DEFAULT_INTERVAL_MS;
            return;
        }
        if (!int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value))
        {
            throw new InvalidOperationException($"{SECTION}:{nameof(IntervalMs)} is \"{text}\", which isn't a whole number.");
        }
        if (value < 0)
        {
            throw new InvalidOperationException($"{SECTION}:{nameof(IntervalMs)} must be 0 (off) or more.");
        }
        IntervalMs = value;
    }

    // The least time between the starts of two partial translations of one deck; 0 is off.
    public int IntervalMs { get; }

    public bool Enabled => IntervalMs > 0;
}
