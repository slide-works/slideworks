namespace SlideWorks.WebApi.Features.DeckFiles.Data;

// A file the presenter handed out in one session (SW-569 C7): the key is both, so a second press adds nothing.
public class DeckFileHandout
{
    public Guid SessionId { get; set; }

    public required string FileId { get; set; }

    public DateTimeOffset At { get; set; }

    // Who pressed Hand out.
    public Guid UserId { get; set; }
}
