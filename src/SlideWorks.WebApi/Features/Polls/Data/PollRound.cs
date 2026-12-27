using SlideWorks.Core.Polls;

namespace SlideWorks.WebApi.Features.Polls.Data;

// One round of a poll in one audience session (V2, D7; SW-9 Q2). Number starts at 1 per poll per session. A round with no
// OpenedAt is a draft (a new round on a manual poll, not opened yet); with OpenedAt and no ClosedAt it is open; with
// ClosedAt it is closed, and Final and JoinedAtClose are written in the same transaction. A session has at most one round
// of each kind without ClosedAt (draft or open), which a partial unique index enforces. A quiz's scheduled round has OpensAt
// and no OpenedAt (C5). Number is unique per poll, session and kind. Rounds are closed, never deleted. Only Features/Polls,
// Features/Qa and Features/Quiz write them.
public class PollRound
{
    public Guid Id { get; set; }

    public Guid PollId { get; set; }

    // Copied from the round's poll, except on a quiz round: it is Quiz, and the quiz slide's poll is Slide.
    public PollKind Kind { get; set; }

    // The slide, for a slide round or a quiz round; null for a Q&A round.
    public Guid? SlideId { get; set; }

    public Guid SessionId { get; set; }

    public int Number { get; set; }

    public DateTimeOffset? OpenedAt { get; set; }

    public DateTimeOffset? ClosedAt { get; set; }

    // The round's full time in milliseconds, any added time included, and when it runs out. Both null without a limit,
    // and both kept after the round closes.
    public int? LimitMs { get; set; }

    public DateTimeOffset? ClosesAt { get; set; }

    public DateTimeOffset? RevealedAt { get; set; }

    public DateTimeOffset? AnswerShownAt { get; set; }

    // How many guests had joined the session when the round closed, for the response rate (V10).
    public int? JoinedAtClose { get; set; }

    public PollFinal? Final { get; set; }

    // The question's shape when the round opened (SW-10 C4), or null on a poll. PollReader.IsCurrent reads it.
    public string? Shape { get; set; }

    // The next four are set only on a quiz round (C5): the run it belongs to, its 1-based question, the correct option as
    // it was copied at opening, and when a scheduled round is to open.
    public Guid? QuizRunId { get; set; }

    public int? Question { get; set; }

    public int? Correct { get; set; }

    public DateTimeOffset? OpensAt { get; set; }
}
