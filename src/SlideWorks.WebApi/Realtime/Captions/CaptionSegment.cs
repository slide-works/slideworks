namespace SlideWorks.WebApi.Realtime.Captions;

// One line the speaker's phone heard, sent by SendCaption (L1). Seq counts up from 1 per run, and a partial and the final
// of one line share it. HeardAtMs is the phone's epoch milliseconds at the end of the phrase, SttMs its decode time, Slide
// is 1-based, Confidence 0-1, and Lang a LanguageCatalogue code.
public sealed record CaptionSegment(
    long Seq,
    CaptionKind Kind,
    string Lang,
    int Slide,
    long HeardAtMs,
    int SttMs,
    string Text,
    string SttModel,
    double Confidence);
