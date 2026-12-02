using SlideWorks.WebApi.Features.Live;

namespace SlideWorks.WebApi.Tests.Support;

// IScreenCaptions that answers the language it was given (as heard by default), or throws once Throws is set.
public sealed class FakeScreenCaptions : IScreenCaptions
{
    public string? Language { get; set; }

    public bool Throws { get; set; }

    public Task<ScreenCaptionsView> ForDeckAsync(string deckId, CancellationToken cancellationToken)
    {
        if (Throws)
        {
            throw new InvalidOperationException("screen captions store is down");
        }
        IReadOnlyList<string> languages = Language is null ? [] : ["en", Language];
        return Task.FromResult(new ScreenCaptionsView(Language, languages));
    }
}
