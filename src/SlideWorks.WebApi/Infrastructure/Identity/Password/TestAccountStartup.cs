using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Infrastructure.Identity.Password;

// With the review account on, makes sure its person exists and is approved before the server takes requests, through
// IUserDirectory like any other person. Runs after the migrations (Program.cs applies them before the host starts).
// A person an admin has rejected or revoked stays rejected, so revoking the account turns it off without a restart.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class TestAccountStartup(TestAccountSettings settings, IServiceScopeFactory scopes, ILogger<TestAccountStartup> logger) : IHostedService
{
    public const string DISPLAY_NAME = "App Review";

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (settings.Email is not { } email)
        {
            return;
        }
        using var scope = scopes.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<IUserDirectory>().FindOrCreateApprovedAsync(email, DISPLAY_NAME);
        logger.LogInformation("Password sign-in is on for the review account ({Access})", user.Access);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
