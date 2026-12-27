using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.Quiz;

// Moves everything timed in a poll's or quiz's message to the moment of sending: the round clock's now (RoundClocks) and a
// quiz's now, with the time passed since taken off opensInMs. Every send of an activity or a presenter view calls it right
// before it goes. A poll has no quiz, so only its clock moves.
public static class ActivityClocks
{
    private const string QUIZ = "quiz";
    private const string NOW = "now";
    private const string OPENS_IN = "opensInMs";

    public static PollActivity Restamp(PollActivity activity, DateTimeOffset now)
    {
        var clocked = activity with { Clock = RoundClocks.Restamp(activity.Clock, now) };
        if (activity.Quiz is not { } quiz)
        {
            return clocked;
        }
        var at = now.ToUnixTimeMilliseconds();
        return clocked with { Quiz = quiz with { Now = at, OpensInMs = Left(quiz.OpensInMs, quiz.Now, at) } };
    }

    public static PollControlView Restamp(PollControlView view, DateTimeOffset now)
    {
        var clocked = view with { Clock = RoundClocks.Restamp(view.Clock, now) };
        if (view.Quiz is not { } quiz)
        {
            return clocked;
        }
        var at = now.ToUnixTimeMilliseconds();
        return clocked with { Quiz = quiz with { Now = at, OpensInMs = Left(quiz.OpensInMs, quiz.Now, at) } };
    }

    // The same for an activity that is already JSON. One with neither a clock nor a quiz is returned as it is.
    public static JsonElement? Restamp(JsonElement? activity, DateTimeOffset now)
    {
        var clocked = RoundClocks.Restamp(activity, now);
        if (clocked is not { ValueKind: JsonValueKind.Object } element
            || !element.TryGetProperty(QUIZ, out var quiz)
            || quiz.ValueKind != JsonValueKind.Object)
        {
            return clocked;
        }
        var node = JsonObject.Create(element)!;
        var at = now.ToUnixTimeMilliseconds();
        var left = quiz.GetProperty(OPENS_IN);
        node[QUIZ]![OPENS_IN] = Left(left.ValueKind == JsonValueKind.Null ? null : left.GetInt32(), quiz.GetProperty(NOW).GetInt64(), at);
        node[QUIZ]![NOW] = at;
        return JsonSerializer.SerializeToElement(node);
    }

    // What is left of opensInMs, which counted from then, at the moment at. Never more than it was, and never below 0.
    private static int? Left(int? opensInMs, long then, long at)
        => opensInMs is { } left ? (int)Math.Clamp(left - (at - then), 0, left) : null;
}
