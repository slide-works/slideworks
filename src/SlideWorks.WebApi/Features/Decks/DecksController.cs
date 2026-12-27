using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Decks.Families;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Decks;

// The presenter's decks. Signed out, the fallback policy answers 401 before this runs.
[Route("api/decks")]
public class DecksController(DeckCommands commands, DeckQueries queries, DeckDeletion deletion, DeckRecovery recovery, DeckReader reader, IDeckFolders folders, IDeckFamilies families) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<DecksLibraryView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<DecksLibraryView> Library() => queries.LibraryAsync();

    // The owner's deck page. Anyone else, a viewer included, gets 404: viewers open the player.
    [HttpGet("{id}")]
    [ProducesResponseType<DeckPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckPageView> Get(string id) => queries.PageAsync(id);

    // The first slide, for the library's thumbnails, or slide n when the deck has it. Viewers may read it.
    [HttpGet("{id}/cover")]
    [ProducesResponseType<DeckCoverView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeckCoverView> Cover(string id, [FromQuery] int? slide = null) => reader.GetCoverAsync(id, slide);

    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    // 409 has two bodies, and one status can declare only one: ErrorResponse (the deck is being presented), or
    // RefusalResponse { error: "decksInsideChanged", message } when the decks inside aren't the ones confirmed (C6).
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> Delete(string id, [FromBody] DeleteDeckRequest request)
        => NoContentAfter(deletion.DeleteAsync(id, request.Confirmed, request.Inside, tool: null));

    [HttpGet("trash")]
    [ProducesResponseType<DecksTrashView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<DecksTrashView> Trash() => recovery.ListAsync();

    [HttpPost("{id}/restore")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> Restore(string id, [FromBody] RestoreDeckRequest request)
        => NoContentAfter(recovery.RestoreAsync(id, request.Confirmed, tool: null));

    [HttpPut("{id}/folder")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> Folder(string id, DeckFolderRequest request)
        => NoContentAfter(folders.MoveDeckAsync(id, request.FolderId));

    [HttpPut("{id}/pin")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Pin(string id, DeckPinRequest request)
        => NoContentAfter(folders.SetPinnedAsync(id, request.Pinned));

    [HttpPut("{id}/parent")]
    [ProducesResponseType<DeckMoveResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<DeckMoveResult> Parent(string id, DeckMoveRequest request) => families.MoveAsync(id, request);

    [HttpPost]
    [ProducesResponseType<CreateDeckResult>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<ObjectResult> Create(CreateDeckRequest request)
        => StatusCode(StatusCodes.Status201Created, CreateDeckResult.From(await commands.CreateAsync(request, tool: null)));
}
