using System.Text.Json;

namespace SlideWorks.LoadTest;

// The parts of the guest poll view (guest-poll.json) and the answer response the harness reads. Everything else, including
// fields added later, is ignored.
public static class PollWire
{
    public static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web);

    public sealed record View(Activity? Activity, Mine? Mine, Tally? Tally);

    // Ask is there on a question (SW-10 C5) and not on a poll. Options are then the question's texts.
    public sealed record Activity(string? Round, string? Phase, IReadOnlyList<string>? Options, string? Results, Ask? Ask = null);

    // What an answer to a question depends on: the scale's ends, and how points are given.
    public sealed record Ask(string? Type, int Min, int Max, string? Voting);

    public sealed record Mine(int Revision);

    public sealed record Tally(int Answered);

    public sealed record Refusal(string? Error);
}
