using Agoda.IoC.Core;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Polls;

// The gone event of a quick poll (C3). It takes PollPublisher's lock for the deck and its seq inside it, so it goes out
// after every view that publisher had already started on, with a higher seq. A dismissed quick poll can no longer be read,
// and nobody reads more of this view than the quick poll's id and dismissed, so everything else in it is empty (the preset
// is the first one only because the record has to name one).
[RegisterSingleton(For = typeof(IQuickGonePublisher))]
public sealed class QuickGonePublisher(IAudienceEvents events, ILiveSeq seq, ILiveLocks locks) : IQuickGonePublisher
{
    public async Task PublishGoneAsync(string deckId, int slide, Guid quickId)
    {
        await using var lease = await locks.AcquireAsync(LiveKeys.PollPublishLock(deckId));
        var stamp = await seq.NextAsync(LiveScopes.POLL);
        var view = new PollControlView(
            stamp, slide, null, 1, PollPhase.Draft, PollSettings.Default, "", [], 0, 0, [], false, false, false, [],
            Quick: new QuickControl(quickId.ToString(), QuickPreset.YesNo, Typed: false, Small: false, Dismissed: true, QuickSaved.None));
        await events.PublishDeliveredAsync(new PollControl(deckId, view));
    }
}
