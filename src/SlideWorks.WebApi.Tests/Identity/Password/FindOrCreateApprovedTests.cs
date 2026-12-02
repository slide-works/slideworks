using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Password;

// IUserDirectory.FindOrCreateApprovedAsync, which the review account's startup calls: through the app's own container,
// as UserDirectoryTests checks the Google upsert.
[TestFixture]
public class FindOrCreateApprovedTests : ApiTestFixture
{
    [Test]
    public async Task FindOrCreate_WhenEmailIsNew_ShouldCreateApprovedNonAdmin()
    {
        var email = $"New-{Guid.NewGuid():N}@Example.com ";

        var user = await FindOrCreateAsync(email);

        user.Email.ShouldBe(email.Trim().ToLowerInvariant());
        user.Name.ShouldBe("App Review");
        user.Access.ShouldBe(UserAccess.Approved);
        user.IsAdmin.ShouldBeFalse();
        user.AccessChangedBy.ShouldBeNull();
        (await FindOrCreateAsync(email)).Id.ShouldBe(user.Id);
    }

    [Test]
    public async Task FindOrCreate_WhenPersonIsPending_ShouldApproveThemKeepingTheirName()
    {
        var pending = TestUser.NewPending();
        using (var scope = Factory.Services.CreateScope())
        {
            (await TestPeople.SignInAsync(scope.ServiceProvider, pending)).Access.ShouldBe(UserAccess.Pending);
        }

        var user = await FindOrCreateAsync(pending.Email);

        user.Access.ShouldBe(UserAccess.Approved);
        user.Name.ShouldBe(pending.Name);
        user.IsAdmin.ShouldBeFalse();
    }

    [Test]
    public async Task FindOrCreate_WhenPersonIsAdmin_ShouldLeaveThemAsTheyAre()
    {
        using (var scope = Factory.Services.CreateScope())
        {
            await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.Ada);
        }

        var user = await FindOrCreateAsync(TestUser.Ada.Email);

        user.IsAdmin.ShouldBeTrue();
        user.Name.ShouldBe(TestUser.Ada.Name);
    }

    private async Task<User> FindOrCreateAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IUserDirectory>().FindOrCreateApprovedAsync(email, "App Review");
    }
}
