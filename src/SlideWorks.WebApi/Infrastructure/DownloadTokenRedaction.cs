using System.Text.RegularExpressions;
using Serilog.Core;
using Serilog.Events;

namespace SlideWorks.WebApi.Infrastructure;

// Whoever holds a one-time file address gets what it gives: a guest's /api/join/downloads/{token} (SW-569 C11) and an
// agent's /api/deck-files/uploads/{token} and downloads/{token} (C4). So the token is cut from every log event that names
// one: the request's path on an event written during the request, and the path in ASP.NET's own request lines.
public sealed partial class DownloadTokenRedaction : ILogEventEnricher
{
    public const string REDACTED = "{token}";

    public void Enrich(LogEvent logEvent, ILogEventPropertyFactory propertyFactory)
    {
        List<LogEventProperty>? redacted = null;
        foreach (var (name, value) in logEvent.Properties)
        {
            if (value is ScalarValue { Value: string or PathString } scalar && scalar.Value.ToString() is { } text && Token().IsMatch(text))
            {
                (redacted ??= []).Add(new LogEventProperty(name, new ScalarValue(Token().Replace(text, REDACTED))));
            }
        }

        foreach (var property in redacted ?? [])
        {
            logEvent.AddOrUpdateProperty(property);
        }
    }

    [GeneratedRegex(@"(?<=/api/(?:join/downloads|deck-files/(?:uploads|downloads))/)[^/\s?#""']+", RegexOptions.IgnoreCase)]
    private static partial Regex Token();
}
