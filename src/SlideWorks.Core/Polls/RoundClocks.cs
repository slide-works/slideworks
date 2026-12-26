using System.Text.Json;
using System.Text.Json.Nodes;

namespace SlideWorks.Core.Polls;

// Makes a round's clock and moves its Now to the moment of sending. Every send of a view or event with a clock restamps it
// right before it goes, since it may have been composed a while ago, or be a cached state going out again.
public static class RoundClocks
{
    private const string CLOCK = "clock";

    // Null without a limit. Only an open round has a clock, so callers ask only for one.
    public static RoundClock? Of(DateTimeOffset? closesAt, int? limitMs, DateTimeOffset now)
        => closesAt is { } end && limitMs is { } limit
            ? new RoundClock(end.ToUnixTimeMilliseconds(), limit, now.ToUnixTimeMilliseconds())
            : null;

    public static RoundClock? Restamp(RoundClock? clock, DateTimeOffset now)
        => clock is null ? null : clock with { Now = now.ToUnixTimeMilliseconds() };

    // The same for an activity that is already JSON. One without a clock is returned as it is.
    public static JsonElement? Restamp(JsonElement? activity, DateTimeOffset now)
    {
        if (activity is not { ValueKind: JsonValueKind.Object } element || !element.TryGetProperty(CLOCK, out _))
        {
            return activity;
        }
        var node = JsonObject.Create(element)!;
        node[CLOCK]!["now"] = now.ToUnixTimeMilliseconds();
        return JsonSerializer.SerializeToElement(node);
    }
}
