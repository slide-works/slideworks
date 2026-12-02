namespace SlideWorks.WebApi.Features.LiveSpeech.SpeakerView;

// The link the app's WebViews open to show a deck's slides on the speaker's phone (L7). Only someone who can present the
// deck gets one; anyone else is told the deck wasn't found.
public interface ISpeakerViews
{
    Task<SpeakerViewToken> IssueAsync(string deckId);
}
