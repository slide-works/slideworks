namespace SlideWorks.Core.Captions;

// Fixed text rules for a caption line. Pure, never throws.
public static class CaptionTextRules
{
    // TODO: add the Thai spacing and repeat-mark rules; for now this only trims.
    public static string Apply(string text, string lang) => text.Trim();
}
