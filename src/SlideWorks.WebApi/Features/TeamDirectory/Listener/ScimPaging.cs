using System.Globalization;

namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// The page a list request asks for (RFC 7644 section 3.4.2.4): startIndex counts from 1, and a value out of range is
// brought into it. Order by id, then Skip(Skip).Take(Count).
public sealed record ScimPaging(int StartIndex, int Count)
{
    public const int DEFAULT_COUNT = 100;

    public const int MAX_COUNT = 500;

    public int Skip => StartIndex - 1;

    public static ScimPaging From(IQueryCollection query)
        => new(
            Math.Max(Number(query, "startIndex") ?? 1, 1),
            Math.Clamp(Number(query, "count") ?? DEFAULT_COUNT, 0, MAX_COUNT));

    private static int? Number(IQueryCollection query, string name)
    {
        if (!query.TryGetValue(name, out var values))
        {
            return null;
        }
        return int.TryParse(values.ToString(), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var number)
            ? number
            : throw new ScimException(StatusCodes.Status400BadRequest, $"{name} must be a whole number.", "invalidValue");
    }
}
