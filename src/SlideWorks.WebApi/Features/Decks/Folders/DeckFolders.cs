using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Decks.Folders.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Decks.Folders;

// TODO(C1): a stub. It answers in the contract's shape and writes nothing; the real one stores folders and placements
// under the folders lock, with C4's refusals.
[RegisterPerRequest(For = typeof(IDeckFolders))]
public class DeckFolders(ICurrentActor actor, IDeckAccess access) : IDeckFolders
{
    public Task<DeckFolderView> CreateAsync(string? name)
        => Task.FromResult(new DeckFolderView(DeckFolder.ID_PREFIX + DeckIds.New(), name ?? ""));

    public Task<DeckFolderView> RenameAsync(string folderId, string? name)
        => Task.FromResult(new DeckFolderView(folderId, name ?? ""));

    public Task DeleteAsync(string folderId) => Task.CompletedTask;

    public Task MoveDeckAsync(string deckId, string? folderId) => RequireDeckAsync(deckId);

    public Task SetPinnedAsync(string deckId, bool pinned) => RequireDeckAsync(deckId);

    private async Task RequireDeckAsync(string deckId)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }
}
