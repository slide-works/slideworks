using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxyAdoptTests : ApiTestFixture
{
    [Test]
    public async Task AdoptByEmail_WhenEmailIsNew_ShouldCreateApprovedWithNoGoogleSubject()
    {
        const string email = "proxy.new@approved.test";

        var account = await AdoptAsync(email, name: null);

        account.MaySignIn.ShouldBeTrue();
        account.User.Email.ShouldBe(email);
        account.User.Access.ShouldBe(UserAccess.Approved);
        account.User.GoogleSubject.ShouldBeNull();
        account.User.PictureUrl.ShouldBeNull();
        account.User.Name.ShouldBe("proxy.new");
    }

    // A header can't carry NUL, but the token-based proxy identity can: the name is stored without it, not a 500 on Postgres.
    [Test]
    public async Task AdoptByEmail_WhenNameHasNul_ShouldStoreItWithoutTheNul()
    {
        var account = await AdoptAsync("proxy.nul@approved.test", "Quinn\0 Ames\0");

        account.MaySignIn.ShouldBeTrue();
        account.User.Name.ShouldBe("Quinn Ames");
        var again = await AdoptAsync("proxy.nul@approved.test", "Quinn\0 Amesbury");
        again.User.Name.ShouldBe("Quinn Amesbury");
    }

    [Test]
    public async Task AdoptByEmail_WhenRejected_ShouldStayRejectedAndRefuseSignIn()
    {
        const string email = "proxy.rejected@approved.test";
        const string name = "Rejected Person";
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var existing = new User
            {
                Id = Guid.NewGuid(),
                Email = email,
                Name = name,
                GoogleSubject = TestUser.NewApproved().GoogleSubject,
                Access = UserAccess.Rejected,
                CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
            };
            db.Users.Add(existing);
            await db.SaveChangesAsync();
        }

        (await CountUsersAsync(email)).ShouldBe(1);

        var account = await AdoptAsync(email, "Should Not Apply");

        account.MaySignIn.ShouldBeFalse();
        account.User.Access.ShouldBe(UserAccess.Rejected);
        account.User.Name.ShouldBe(name);
        (await CountUsersAsync(email)).ShouldBe(1);
    }

    private async Task<ProxyAccount> AdoptAsync(string email, string? name)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IUserDirectory>().AdoptByEmailAsync(email, name);
    }

    private async Task<int> CountUsersAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Users.CountAsync(u => u.Email == email);
    }
}