using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity.Gate;

namespace SlideWorks.WebApi.Features.Accounts.Admin;

// Admins decide who may use the server (S5). Every action takes the list's q and page too, and answers with
// that page of the refreshed admin-users view.
[Route("api/admin/users")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminUsersController(AdminUserCommands commands) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<AdminUsersView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminUsersView> List([FromQuery] AdminUsersQuery query) => commands.ListAsync(query);

    [HttpPost("{id:guid}/approve")]
    [ProducesResponseType<AdminUsersView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminUsersView> Approve(Guid id, [FromQuery] AdminUsersQuery query) => commands.ApproveAsync(id, query);

    [HttpPost("{id:guid}/reject")]
    [ProducesResponseType<AdminUsersView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminUsersView> Reject(Guid id, [FromQuery] AdminUsersQuery query) => commands.RejectAsync(id, query);

    [HttpPost("{id:guid}/make-admin")]
    [ProducesResponseType<AdminUsersView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminUsersView> MakeAdmin(Guid id, [FromQuery] AdminUsersQuery query) => commands.MakeAdminAsync(id, query);

    [HttpPost("{id:guid}/remove-admin")]
    [ProducesResponseType<AdminUsersView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminUsersView> RemoveAdmin(Guid id, [FromQuery] AdminUsersQuery query) => commands.RemoveAdminAsync(id, query);

    [HttpPost("{id:guid}/revoke")]
    [ProducesResponseType<AdminUsersView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminUsersView> Revoke(Guid id, [FromQuery] AdminUsersQuery query) => commands.RevokeAsync(id, query);
}
