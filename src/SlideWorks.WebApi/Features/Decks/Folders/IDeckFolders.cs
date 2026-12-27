using SlideWorks.WebApi.Features.Decks.Folders.Views;

namespace SlideWorks.WebApi.Features.Decks.Folders;

// The caller's folders and pins (C4), private to them: the REST routes and the folder and pin MCP tools both call this,
// so both refuse the same way.
public interface IDeckFolders
{
    Task<DeckFolderView> CreateAsync(string? name);

    Task<DeckFolderView> RenameAsync(string folderId, string? name);

    Task DeleteAsync(string folderId);

    // A null folderId takes the deck out of its folder.
    Task MoveDeckAsync(string deckId, string? folderId);

    Task SetPinnedAsync(string deckId, bool pinned);
}
