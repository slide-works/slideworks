namespace SlideWorks.WebApi.Infrastructure.Identity.Password;

// POST /api/signin/password. ReturnTo is the sign-in page's returnTo, checked as Google sign-in checks it (ReturnTo).
public sealed record PasswordSignInRequest(string? Email, string? Password, string? ReturnTo);
