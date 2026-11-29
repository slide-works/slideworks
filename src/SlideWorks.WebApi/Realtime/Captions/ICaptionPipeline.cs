namespace SlideWorks.WebApi.Realtime.Captions;

// What happens to a valid segment of a live room (L9). The hub calls it only for a live room and a valid segment.
// AcceptAsync returns as soon as the segment is queued: translation and sending run on a per-deck ordered queue, so finals
// reach each group in seq order.
public interface ICaptionPipeline
{
    ValueTask AcceptAsync(string deckId, CaptionSegment segment, CaptionsRoomState room, CancellationToken cancellationToken);
}
