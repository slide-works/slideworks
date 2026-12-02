namespace SlideWorks.WebApi.Realtime.Captions;

// Whether a caption line is still being heard (a partial) or finished (a final). On the wire as "partial" or "final".
public enum CaptionKind
{
    Partial,
    Final,
}
