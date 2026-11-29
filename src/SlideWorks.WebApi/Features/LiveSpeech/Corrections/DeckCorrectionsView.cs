namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// One heard-to-meant pair on the wire (src/contracts/screens/deck-corrections.json).
public sealed record DeckCorrectionInput(string Heard, string Meant);

// GET and PUT /api/decks/{id}/corrections: the deck's list in order, up to 30 technical-looking terms from its slides the
// owner may add, and the most pairs a deck can hold.
public sealed record DeckCorrectionsView(IReadOnlyList<DeckCorrectionInput> Corrections, IReadOnlyList<string> Suggestions, int Max);

// One pair of a PUT body as sent: either side may be missing or null, which the command refuses as correction_empty.
public sealed record PutDeckCorrection(string? Heard, string? Meant);

// PUT body: replaces the whole list in the given order. A missing or null list is refused as corrections_missing.
public sealed record PutDeckCorrectionsRequest(IReadOnlyList<PutDeckCorrection?>? Corrections);
