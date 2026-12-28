using SlideWorks.Core.Polls.Quick;

namespace SlideWorks.WebApi.Features.QuickPolls.Data;

// A question the presenter asked mid-talk (SW-619 C1): what was asked, on which slide and in which audience session. Its
// answers are those of the rounds of its poll (PollKind.Quick), and it is kept once a closed round has one. A row with no
// DismissedAt is the session's current quick poll; a partial unique index allows one. Rows are dismissed, never deleted.
public class QuickPoll
{
    public Guid Id { get; set; }

    // The poll its rounds belong to. Null for a preset that runs no rounds.
    public Guid? PollId { get; set; }

    public required string DeckId { get; set; }

    public Guid SessionId { get; set; }

    public Guid AskedOnSlideId { get; set; }

    // The slide's 1-based number when the question was asked.
    public int AskedOnNumber { get; set; }

    public QuickPreset Preset { get; set; }

    public required string Layout { get; set; }

    public required string SlotsJson { get; set; }

    // Whether the presenter typed any of the answer texts.
    public bool Typed { get; set; }

    public bool Small { get; set; }

    public DateTimeOffset StartedAt { get; set; }

    public DateTimeOffset? DismissedAt { get; set; }

    // Set, with SaveQuestion, while a save waits for the talk to end.
    public DateTimeOffset? SaveRequestedAt { get; set; }

    public string? SaveQuestion { get; set; }

    public Guid? SavedSlideId { get; set; }
}
