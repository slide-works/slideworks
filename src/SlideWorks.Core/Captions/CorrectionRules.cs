namespace SlideWorks.Core.Captions;

// Applies a deck's corrections list to a caption line. Pure, never throws.
public static class CorrectionRules
{
    // TODO: replace each Heard with its Meant (whole words, case-insensitive, longest first); for now the text is returned unchanged.
    public static string Apply(string text, IReadOnlyList<DeckCorrection> corrections) => text;
}
