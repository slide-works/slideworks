using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime.Captions;

// TODO: translate finals for each reading language, in seq order on a per-deck queue, and record each line and delivery
[RegisterSingleton(For = typeof(ICaptionPipeline))]
public sealed class HeardOnlyCaptionPipeline(IAudienceEvents events) : ICaptionPipeline
{
    // Sends the segment as heard to the guests who read that language and to the owner's screens.
    public async ValueTask AcceptAsync(string deckId, CaptionSegment segment, CaptionsRoomState room, CancellationToken cancellationToken)
    {
        await events.PublishAsync(Line(deckId, segment, AudienceSlideGroups.Name(deckId, segment.Lang)));
        await events.PublishAsync(Line(deckId, segment, DeckHub.AudienceWatchGroupName(deckId)));
    }

    private static CaptionLine Line(string deckId, CaptionSegment segment, string group)
        => new(deckId, segment.Seq, segment.Kind, segment.Lang, segment.Lang, segment.Text, true, segment.Slide) { Group = group };
}
