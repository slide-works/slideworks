namespace SlideWorks.WebApi.Features.OpenResponses.Data;

// One round of an open-response slide in one live session. Number is 1-based per slide and session, and New round adds the
// next one. Revision goes up on every change a guest or the presenter makes, and orders the views and events a screen gets.
// A guest's send is tied to its round by the id alone.
public class OpenRound
{
    public Guid Id { get; set; }
    public Guid OpenResponseId { get; set; }
    public Guid SessionId { get; set; }
    public int Number { get; set; }
    public int Revision { get; set; }
    // The slide's question as the round opened. Null on a quick poll's round, whose own row has the wording, and on a
    // round opened before questions were kept.
    public string? Question { get; set; }
    public DateTimeOffset? OpenedAt { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    // The round's full time in milliseconds, any added time included, and when it runs out. Both null without a limit,
    // and both kept after the round closes.
    public int? LimitMs { get; set; }
    public DateTimeOffset? ClosesAt { get; set; }
    public DateTimeOffset? RevealedAt { get; set; }
    // The guests connected when a quick poll's round closed, as PollRound keeps them. Null while it is open and on a
    // slide's own rounds.
    public int? JoinedAtClose { get; set; }
}
