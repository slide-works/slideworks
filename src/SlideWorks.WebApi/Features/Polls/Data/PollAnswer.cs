namespace SlideWorks.WebApi.Features.Polls.Data;

// One guest's answer in one round (V2), keyed by the round and the guest's sw_guest id. Picks are 0-based option
// positions, ascending. Revision starts at 1 and goes up by one on each replace. An answer is replaced, never deleted, and
// is read only to replace it, to return it to its own guest and to rebuild the tally: never listed by who picked what (D5).
// Only Features/Polls and Features/Quiz write it.
public class PollAnswer
{
    public Guid RoundId { get; set; }

    public required string GuestId { get; set; }

    public required IReadOnlyList<int> Picks { get; set; }

    // The guest's own words on a text or word-cloud question, or null on a choice poll.
    public string? Text { get; set; }

    // A question's answer (SW-10 C2), in the order the guest sent it and never sorted; null on a poll and in Q&A. A
    // question's Picks are empty.
    public IReadOnlyList<int>? Values { get; set; }

    public int Revision { get; set; }

    // In a quiz (C5), the milliseconds from the round's opening to the answer's arrival, 0 to the limit; else null.
    public int? ElapsedMs { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
