using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Decks.Folders.Views;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Decks.Folders;

// The caller's folders on the decks page (C4). Putting a deck in one is a deck route: PUT /api/decks/{id}/folder.
[Route("api/folders")]
public class FoldersController(IDeckFolders folders) : ApiControllerBase
{
    [HttpPost]
    [ProducesResponseType<DeckFolderView>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<ObjectResult> Create(FolderNameRequest request)
        => StatusCode(StatusCodes.Status201Created, await folders.CreateAsync(request.Name));

    [HttpPut("{id}")]
    [ProducesResponseType<DeckFolderView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<DeckFolderView> Rename(string id, FolderNameRequest request) => folders.RenameAsync(id, request.Name);

    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Delete(string id) => NoContentAfter(folders.DeleteAsync(id));
}
