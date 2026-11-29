namespace SlideWorks.WebApi.Infrastructure.Identity.Google;

// GET /api/signin/options: what the sign-in page offers. Google is false when sign-in isn't set up on this server.
// Password is true only while the review account is on (TestAccountSettings), and the page then offers the email form.
public sealed record SignInOptionsView(bool Google, bool Password);
