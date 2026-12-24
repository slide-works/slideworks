using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages;

// The pages list and the page editor. Signed out, the fallback policy answers 401 before this runs. A page the caller may
// not see is 404; a refusal is PageErrors' 400, or 409 for a stale revision; an unknown scope or a bad cursor is the generic 400.
[Route("api/pages")]
[PageErrors]
public class PagesController(IPageQueries queries, IPageCommands commands, ICurrentActor actor) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<PagesView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<PagesView> List(string? scope, string? q, string? cursor) => queries.ListAsync(actor, PageScopes.Parse(scope), q, cursor);

    [HttpPost]
    [ProducesResponseType<PageEditorView>(StatusCodes.Status201Created)]
    [ProducesResponseType<PageErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public async Task<ObjectResult> Create(PageWrite write) => StatusCode(StatusCodes.Status201Created, await commands.CreateAsync(actor, write));

    [HttpGet("{id}")]
    [ProducesResponseType<PageEditorView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PageEditorView> Get(string id) => queries.GetAsync(actor, id);

    [HttpPut("{id}")]
    [ProducesResponseType<PageEditorView>(StatusCodes.Status200OK)]
    [ProducesResponseType<PageErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<PageErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<PageEditorView> Update(string id, PageUpdateRequest request) => commands.UpdateAsync(actor, id, request.ToPatch(), request.Revision);

    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<PageErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Delete(string id) => NoContentAfter(commands.DeleteAsync(actor, id));

    [HttpPost("{id}/duplicate")]
    [ProducesResponseType<PageEditorView>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<ObjectResult> Duplicate(string id) => StatusCode(StatusCodes.Status201Created, await commands.DuplicateAsync(actor, id));
}
