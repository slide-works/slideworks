using System.Text.Json;
using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// The one filter the listener takes: <attribute> eq "<value>", the value written as a JSON string.
public sealed partial record ScimFilter(string Attribute, string Value)
{
    // The request's filter, or null without one. Attribute comes back spelled as in attributes; any other attribute, and
    // any other shape, is a 400.
    public static ScimFilter? From(IQueryCollection query, params string[] attributes)
    {
        if (!query.TryGetValue("filter", out var filter))
        {
            return null;
        }
        var match = Shape().Match(filter.ToString());
        var attribute = attributes.FirstOrDefault(name => name.Equals(match.Groups["attribute"].Value, StringComparison.OrdinalIgnoreCase));
        if (match.Success && attribute is not null && Unquote(match.Groups["value"].Value) is { } value)
        {
            return new ScimFilter(attribute, value);
        }
        throw new ScimException(StatusCodes.Status400BadRequest,
            $"The filter must be {string.Join(" or ", attributes.Select(name => $"{name} eq \"…\""))}.", "invalidFilter");
    }

    // Null for an escape that JSON doesn't have.
    private static string? Unquote(string quoted)
    {
        try
        {
            return JsonSerializer.Deserialize<string>(quoted);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    [GeneratedRegex("""^\s*(?<attribute>[A-Za-z]+)\s+eq\s+(?<value>"(?:[^"\\]|\\.)*")\s*$""", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 1000)]
    private static partial Regex Shape();
}
