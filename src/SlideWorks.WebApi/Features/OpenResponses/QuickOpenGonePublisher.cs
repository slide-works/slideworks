using Agoda.IoC.Core;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.OpenResponses;

// The gone event of a quick word cloud or short text (C11). Dismissal is for good by id, so it needs no sequence. A
// dismissed quick poll can no longer be read, and nobody reads more of this event than the quick poll's id and dismissed,
// so everything else in it is empty.
[RegisterSingleton(For = typeof(IQuickOpenGonePublisher))]
public sealed class QuickOpenGonePublisher(IAudienceEvents events) : IQuickOpenGonePublisher
{
    public async Task PublishGoneAsync(string deckId, int slide, Guid quickId, QuickPreset preset)
    {
        var quick = new QuickControl(quickId.ToString(), preset, Typed: false, Small: false, Dismissed: true, QuickSaved.None);
        foreach (var target in new[] { OpenResponseTarget.Presenter, OpenResponseTarget.Audience })
        {
            AudienceEvent gone = preset switch
            {
                QuickPreset.Cloud => new WordCloudTally(deckId, target, slide, OpenResponsePhase.Draft, null, 1, 0, true, 0, [], Quick: quick),
                QuickPreset.Text => new OpenTextTally(deckId, target, slide, OpenResponsePhase.Draft, null, 1, 0, true, 0, [], Quick: quick),
                _ => throw new ArgumentOutOfRangeException(nameof(preset), preset, "Only a word cloud or short text has an open response."),
            };
            await events.PublishDeliveredAsync(gone);
        }
    }
}
