namespace SlideWorks.WebApi.Features.Accounts.Admin;

// GET /api/admin/users?q=&page=: one page of the accounts that match q, pending first, then approved, then rejected
// (src/contracts/screens/admin-users.json). Total counts every match; PendingCount and AdminCount count everyone.
public sealed record AdminUsersView(
    IReadOnlyList<AdminUserRow> Users,
    int PendingCount,
    int AdminCount,
    int Total,
    int Page,
    int PageSize);
