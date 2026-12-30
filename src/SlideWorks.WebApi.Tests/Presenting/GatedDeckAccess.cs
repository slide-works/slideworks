using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Presenting;

// The real IDeckAccess with a Gate in front of CanPresentAsync, so a test can hold a JoinPresentation inside the hub
// call. A fixture swaps it in with ConfigureTestServices.
public sealed class GatedDeckAccess(DeckAccess inner, Gate gate) : IDeckAccess
{
    public Task<bool> CanViewAsync(string deckId, ICurrentActor actor) => inner.CanViewAsync(deckId, actor);

    public Task<bool> CanEditAsync(string deckId, ICurrentActor actor) => inner.CanEditAsync(deckId, actor);

    public Task<bool> CanCommentAsync(string deckId, ICurrentActor actor) => inner.CanCommentAsync(deckId, actor);

    public Task<bool> IsOwnerAsync(string deckId, ICurrentActor actor) => inner.IsOwnerAsync(deckId, actor);

    public Task<bool> IsDeletedOwnerAsync(string deckId, ICurrentActor actor) => inner.IsDeletedOwnerAsync(deckId, actor);

    public Task<IReadOnlySet<string>> PresentableAsync(IReadOnlyCollection<string> deckIds, ICurrentActor actor) => inner.PresentableAsync(deckIds, actor);

    public async Task<bool> CanPresentAsync(string deckId, ICurrentActor actor)
    {
        await gate.PassAsync(deckId);
        return await inner.CanPresentAsync(deckId, actor);
    }
}
