using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The real IDeckAccess with a test's holds around CanPresentAsync, which a press asks before it writes.
public sealed class HeldDeckAccess(IDeckAccess inner, Func<string, Task> before, Func<string, Task>? after = null) : IDeckAccess
{
    public Task<bool> CanViewAsync(string deckId, ICurrentActor actor) => inner.CanViewAsync(deckId, actor);

    public Task<bool> CanEditAsync(string deckId, ICurrentActor actor) => inner.CanEditAsync(deckId, actor);

    public Task<bool> CanCommentAsync(string deckId, ICurrentActor actor) => inner.CanCommentAsync(deckId, actor);

    public Task<bool> IsOwnerAsync(string deckId, ICurrentActor actor) => inner.IsOwnerAsync(deckId, actor);

    public Task<bool> IsDeletedOwnerAsync(string deckId, ICurrentActor actor) => inner.IsDeletedOwnerAsync(deckId, actor);

    public Task<IReadOnlySet<string>> PresentableAsync(IReadOnlyCollection<string> deckIds, ICurrentActor actor) => inner.PresentableAsync(deckIds, actor);

    public async Task<bool> CanPresentAsync(string deckId, ICurrentActor actor)
    {
        await before(deckId);
        var can = await inner.CanPresentAsync(deckId, actor);
        await (after?.Invoke(deckId) ?? Task.CompletedTask);
        return can;
    }
}
