using Agoda.IoC.Core;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeakerView;

// Only someone who can present the deck gets a link (L7); anyone else is told the deck wasn't found. The token rides in
// the fragment, as RenderPage takes it, so it never reaches a server log or a Referer header.
[RegisterPerRequest(For = typeof(ISpeakerViews))]
public class SpeakerViews(IDeckAccess access, ICurrentActor actor, IRenderTokens tokens, IPublicUrls urls) : ISpeakerViews
{
    public async Task<SpeakerViewToken> IssueAsync(string deckId)
    {
        if (!await access.CanPresentAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        var token = tokens.Issue(deckId, RenderPurpose.Speaker);
        return new SpeakerViewToken(
            $"{urls.Base}/render/{Uri.EscapeDataString(deckId)}/speaker#token={token}",
            (int)RenderTokens.LifetimeOf(RenderPurpose.Speaker).TotalSeconds);
    }
}
