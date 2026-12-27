namespace SlideWorks.WebApi.Features.Accounts.Admin;

// The part of the list the admin is looking at: the search and the page, from 1.
public sealed record AdminUsersQuery(string? Q, int? Page);
