namespace SlideWorks.Core.Captions;

// One entry of a deck's corrections list: what the phone hears and what the speaker meant.
public sealed record DeckCorrection(string Heard, string Meant);
