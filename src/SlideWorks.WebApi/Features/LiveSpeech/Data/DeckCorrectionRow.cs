namespace SlideWorks.WebApi.Features.LiveSpeech.Data;

// One entry of a deck's subtitle corrections list: what the phone hears and what the speaker meant. Position keeps the owner's
// order. Deleted with its deck.
public class DeckCorrectionRow
{
    public Guid Id { get; set; }

    public required string DeckId { get; set; }

    public required string Heard { get; set; }

    public required string Meant { get; set; }

    public int Position { get; set; }
}
