using SlideWorks.WebApi.Features.Accounts;

namespace SlideWorks.WebApi.Infrastructure.Identity;

// Total counts everyone who matches, on any page. Page is the one Users holds.
public sealed record UserPage(IReadOnlyList<User> Users, int Total, int Page);
