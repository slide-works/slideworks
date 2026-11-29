namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// One heard-to-meant pair on the wire (src/contracts/screens/deck-corrections.json).
public sealed record DeckCorrectionInput(string Heard, string Meant);

// GET and PUT /api/decks/{id}/corrections: the deck's list in order, up to 30 technical-looking terms from its slides the
// owner may add, and the most pairs a deck can hold.
public sealed record DeckCorrectionsView(IReadOnlyList<DeckCorrectionInput> Corrections, IReadOnlyList<string> Suggestions, int Max);

// PUT body: replaces the whole list in the given order.
public sealed record PutDeckCorrectionsRequest(IReadOnlyList<DeckCorrectionInput> Corrections);
