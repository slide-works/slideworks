namespace SlideWorks.WebApi.Features.Quiz.Data;

// A guest's name in one audience session, for every quiz in it (C5, C8). Id is random and is the only id that leaves the
// server; GuestId never does. NameKey is the name as it is compared. Rows are never deleted.
public class QuizPlayer
{
    public Guid Id { get; set; }

    public Guid SessionId { get; set; }

    public required string GuestId { get; set; }

    public required string Name { get; set; }

    public required string NameKey { get; set; }

    // The name was suggested for someone who hadn't picked one.
    public bool Assigned { get; set; }

    // Where the quiz was when the row was made: 1 on the start screen, k on question k, null on a board or the winners (C8).
    public int? FromQuestion { get; set; }

    // The presenter changed the name, and the guest hasn't picked one since.
    public bool Renamed { get; set; }

    // The keys of names the presenter took from this person.
    public IReadOnlyList<string> RefusedKeys { get; set; } = [];

    public DateTimeOffset CreatedAt { get; set; }
}
