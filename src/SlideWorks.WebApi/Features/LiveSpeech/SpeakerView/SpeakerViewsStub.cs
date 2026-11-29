using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeakerView;

// TODO: replaced by the real link: the can-present check, then IRenderTokens.Issue with RenderPurpose.Speaker; until then
// every call answers the speaker-view-token.json sample.
[RegisterPerRequest(For = typeof(ISpeakerViews))]
public class SpeakerViewsStub : ISpeakerViews
{
    public Task<SpeakerViewToken> IssueAsync(string deckId)
        => Task.FromResult(LiveSpeechSamples.Read<SpeakerViewToken>(LiveSpeechSamples.SPEAKER_VIEW_TOKEN));
}
