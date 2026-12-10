using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// The playbooks page and the playbook editor. Signed out, the fallback policy answers 401 before this runs. A playbook the
// caller may not see is 404; a refusal is PlaybookErrors' 400, or 409 for a stale revision.
[Route("api/playbooks")]
[PlaybookErrors]
public class PlaybooksController(IPlaybooks playbooks, ICurrentActor actor) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<PlaybooksView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<PlaybooksView> List() => playbooks.ListAsync(actor);

    [HttpPost]
    [ProducesResponseType<PlaybookEditorView>(StatusCodes.Status201Created)]
    [ProducesResponseType<PlaybookErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<ObjectResult> Create(PlaybookWrite write) => StatusCode(StatusCodes.Status201Created, await playbooks.CreateAsync(actor, write));

    [HttpGet("{id}")]
    [ProducesResponseType<PlaybookEditorView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PlaybookEditorView> Get(string id) => playbooks.GetAsync(actor, id);

    [HttpPut("{id}")]
    [ProducesResponseType<PlaybookEditorView>(StatusCodes.Status200OK)]
    [ProducesResponseType<PlaybookErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<PlaybookErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PlaybookEditorView> Update(string id, PlaybookUpdateRequest request) => playbooks.UpdateAsync(actor, id, request.ToPatch(), request.Revision);

    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Delete(string id) => NoContentAfter(playbooks.DeleteAsync(actor, id));

    [HttpPost("{id}/duplicate")]
    [ProducesResponseType<PlaybookEditorView>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<ObjectResult> Duplicate(string id) => StatusCode(StatusCodes.Status201Created, await playbooks.DuplicateAsync(actor, id));
}
