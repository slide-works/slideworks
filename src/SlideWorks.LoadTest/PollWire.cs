using System.Text.Json;

namespace SlideWorks.LoadTest;

// The parts of the guest poll view (guest-poll.json) and the answer response the harness reads. Everything else, including
// fields added later, is ignored.
public static class PollWire
{
    public static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web);

    public sealed record View(Activity? Activity, Mine? Mine, Tally? Tally);

    // Ask is there on a question (SW-10 C5) and not on a poll. Options are then the question's texts.
    public sealed record Activity(string? Round, string? Phase, IReadOnlyList<string>? Options, string? Results, Ask? Ask = null, bool RoomSeesCounts = false, int? Answer = null);

    // What an answer to a question depends on: the scale's ends, how points are given, and a guess's range.
    public sealed record Ask(string? Type, int Min, int Max, string? Voting, int Lowest = 0, int Highest = 0);

    public sealed record Mine(int Revision);

    public sealed record Tally(int Answered);

    public sealed record Refusal(string? Error);
}
