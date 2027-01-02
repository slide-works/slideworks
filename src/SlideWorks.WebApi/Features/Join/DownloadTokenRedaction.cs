using System.Text.RegularExpressions;
using Serilog.Core;
using Serilog.Events;

namespace SlideWorks.WebApi.Features.Join;

// Whoever holds /api/join/downloads/{token} gets the file (SW-569 C11), so the token is cut from every log event that names
// the address: the request's path on an event written during the request, and the path in ASP.NET's own request lines.
public sealed partial class DownloadTokenRedaction : ILogEventEnricher
{
    public const string REDACTED = "{token}";

    public void Enrich(LogEvent logEvent, ILogEventPropertyFactory propertyFactory)
    {
        List<LogEventProperty>? redacted = null;
        foreach (var (name, value) in logEvent.Properties)
        {
            if (value is ScalarValue { Value: { } scalar } && scalar.ToString() is { } text && Token().IsMatch(text))
            {
                (redacted ??= []).Add(new LogEventProperty(name, new ScalarValue(Token().Replace(text, REDACTED))));
            }
        }

        foreach (var property in redacted ?? [])
        {
            logEvent.AddOrUpdateProperty(property);
        }
    }

    [GeneratedRegex(@"(?<=/api/join/downloads/)[^/\s?#""']+", RegexOptions.IgnoreCase)]
    private static partial Regex Token();
}
