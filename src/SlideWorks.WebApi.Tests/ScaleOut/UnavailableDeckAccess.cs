using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// A deck access whose every answer is "live state is unavailable", as a failed Redis would make any live call.
public sealed class UnavailableDeckAccess : IDeckAccess
{
    public Task<bool> CanViewAsync(string deckId, ICurrentActor actor) => throw Unavailable();

    public Task<bool> CanEditAsync(string deckId, ICurrentActor actor) => throw Unavailable();

    public Task<bool> CanCommentAsync(string deckId, ICurrentActor actor) => throw Unavailable();

    public Task<bool> IsOwnerAsync(string deckId, ICurrentActor actor) => throw Unavailable();

    public Task<bool> IsDeletedOwnerAsync(string deckId, ICurrentActor actor) => throw Unavailable();

    public Task<bool> CanPresentAsync(string deckId, ICurrentActor actor) => throw Unavailable();

    public Task<IReadOnlySet<string>> PresentableAsync(IReadOnlyCollection<string> deckIds, ICurrentActor actor) => throw Unavailable();

    private static LiveUnavailableException Unavailable() => new("Redis did not answer.", null);
}
