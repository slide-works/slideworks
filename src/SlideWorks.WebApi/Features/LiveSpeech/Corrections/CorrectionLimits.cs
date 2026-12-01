namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// The limits of a deck's corrections list (C3). A side is counted in text elements, as TextSlot.Length does.
public static class CorrectionLimits
{
    public const int MAX_PAIRS = 100;
    public const int MAX_SIDE = 80;
}
