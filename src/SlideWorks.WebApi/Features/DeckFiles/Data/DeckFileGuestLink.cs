namespace SlideWorks.WebApi.Features.DeckFiles.Data;

// A download address made for one guest in one session (SW-569 C11): the token's hash and what it was made for. It gives
// the file only while RoomFiles still gives it to that guest in that session.
public class DeckFileGuestLink
{
    public required string TokenHash { get; set; }

    public required string FileId { get; set; }

    // The guest's sw_guest id.
    public required string GuestId { get; set; }

    public Guid SessionId { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }
}
