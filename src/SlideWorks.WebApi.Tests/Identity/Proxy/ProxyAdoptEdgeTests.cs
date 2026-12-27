using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxyAdoptEdgeTests : ApiTestFixture
{
    [Test]
    public async Task AdoptByEmail_WhenEmailExists_ShouldKeepIdAccessAndGoogleSubject()
    {
        const string email = "proxy.existing@approved.test";
        const string name = "Existing Person";
        var id = Guid.NewGuid();
        var googleSubject = TestUser.Sam.GoogleSubject;
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new User
            {
                Id = id,
                Email = email,
                Name = name,
                GoogleSubject = googleSubject,
                Access = UserAccess.Pending,
                CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
            });
            await db.SaveChangesAsync();
        }

        var account = await AdoptAsync(email, "Ignored Name");

        account.User.Id.ShouldBe(id);
        account.User.Access.ShouldBe(UserAccess.Pending);
        account.User.GoogleSubject.ShouldBe(googleSubject);
        account.MaySignIn.ShouldBeFalse();
    }

    [Test]
    public async Task AdoptByEmail_WhenNameMissing_ShouldNameFromTheEmailAndKeepIt()
    {
        const string email = "proxy.localpart@approved.test";

        var created = await AdoptAsync(email, name: null);

        created.User.Name.ShouldBe("Proxy Localpart");

        var again = await AdoptAsync(email, name: null);

        again.User.Id.ShouldBe(created.User.Id);
        again.User.Name.ShouldBe("Proxy Localpart");
    }

    [TestCase("prefix.sent@approved.test", "prefix.sent", "Prefix Sent")]
    [TestCase("address.sent@approved.test", "address.sent@approved.test", "Address Sent")]
    [TestCase("blank.sent@approved.test", "   ", "Blank Sent")]
    public async Task AdoptByEmail_WhenNewAndNameIsNotAName_ShouldStoreAReadableOne(string email, string sent, string expected)
    {
        var account = await AdoptAsync(email, sent);

        account.User.Name.ShouldBe(expected);
    }

    [TestCase("old.nameless@approved.test", null, "Old Nameless")]
    [TestCase("old.handle@approved.test", "old.handle", "Old Handle")]
    [TestCase("old.sent@approved.test", "Real Sent Name", "Real Sent Name")]
    public async Task AdoptByEmail_WhenStoredNameIsTheEmailPrefix_ShouldReplaceIt(string email, string? sent, string expected)
    {
        await SeedAsync(email, email.Split('@')[0], nameSetByPerson: false);

        var account = await AdoptAsync(email, sent);

        account.User.Name.ShouldBe(expected);
    }

    [TestCase("kept.prefix@approved.test", "kept.prefix", true)]
    [TestCase("kept.other@approved.test", "Stored Earlier", false)]
    public async Task AdoptByEmail_WhenNoNameAndStoredNameIsNotARawUnsetPrefix_ShouldKeepIt(string email, string stored, bool nameSetByPerson)
    {
        await SeedAsync(email, stored, nameSetByPerson);

        var account = await AdoptAsync(email, name: null);

        account.User.Name.ShouldBe(stored);
    }

    [Test]
    public async Task AdoptByEmail_WhenNameSetByPerson_ShouldLeaveName()
    {
        const string email = "proxy.ownname@approved.test";
        const string storedName = "Chosen By Person";
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new User
            {
                Id = Guid.NewGuid(),
                Email = email,
                Name = storedName,
                GoogleSubject = TestUser.NewApproved().GoogleSubject,
                Access = UserAccess.Approved,
                NameSetByPerson = true,
                CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
            });
            await db.SaveChangesAsync();
        }

        var account = await AdoptAsync(email, "Proxy Name");

        account.User.Name.ShouldBe(storedName);
    }

    [Test]
    public async Task AdoptByEmail_WhenPictureAlreadyStored_ShouldLeavePictureUrl()
    {
        const string email = "proxy.picture@approved.test";
        const string pictureUrl = "https://images.example/stored.png";
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new User
            {
                Id = Guid.NewGuid(),
                Email = email,
                Name = "Picture Person",
                GoogleSubject = TestUser.NewApproved().GoogleSubject,
                PictureUrl = pictureUrl,
                Access = UserAccess.Approved,
                CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
            });
            await db.SaveChangesAsync();
        }

        var account = await AdoptAsync(email, "New Name");

        account.User.PictureUrl.ShouldBe(pictureUrl);
    }

    [Test]
    public async Task AdoptByEmail_WhenEmailDiffersByCase_ShouldFindTheRow()
    {
        const string storedEmail = "proxy.case@approved.test";
        var id = Guid.NewGuid();
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new User
            {
                Id = id,
                Email = storedEmail,
                Name = "Case Person",
                GoogleSubject = TestUser.NewApproved().GoogleSubject,
                Access = UserAccess.Approved,
                CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
            });
            await db.SaveChangesAsync();
        }

        var account = await AdoptAsync("PROXY.CASE@Approved.Test", "Other Name");

        account.User.Id.ShouldBe(id);
        account.User.Email.ShouldBe(storedEmail);
        (await CountUsersAsync(storedEmail)).ShouldBe(1);
    }

    private async Task<ProxyAccount> AdoptAsync(string email, string? name)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IUserDirectory>().AdoptByEmailAsync(email, name);
    }

    private async Task SeedAsync(string email, string name, bool nameSetByPerson)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(new User
        {
            Id = Guid.NewGuid(),
            Email = email,
            Name = name,
            Access = UserAccess.Approved,
            NameSetByPerson = nameSetByPerson,
            CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
        });
        await db.SaveChangesAsync();
    }

    private async Task<int> CountUsersAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Users.CountAsync(u => u.Email == email);
    }

    // IUserDirectory.ADMIN_EMAIL_SETTING is set explicitly; the first admin cannot be undone, so these stay on their own host.
    [TestFixture]
    public class AdminBootstrap : ApiTestFixture
    {
        private const string BootstrapAdminEmail = "proxy.bootstrap-admin@approved.test";

        protected override Dictionary<string, string?> ExtraConfig => new()
        {
            [IUserDirectory.ADMIN_EMAIL_SETTING] = BootstrapAdminEmail,
        };

        [Test]
        public async Task AdoptByEmail_WhenAdminEmailAndNoAdmin_ShouldBootstrap()
        {
            var account = await AdoptAsync(BootstrapAdminEmail, "Bootstrap Admin");

            account.MaySignIn.ShouldBeTrue();
            account.User.Email.ShouldBe(BootstrapAdminEmail);
            account.User.Access.ShouldBe(UserAccess.Approved);
            account.User.IsAdmin.ShouldBeTrue();
            account.User.AccessChangedAt.ShouldNotBeNull();
            account.User.AccessChangedBy.ShouldBeNull();
        }

        [Test]
        public async Task AdoptByEmail_WhenAdminExists_ShouldNotBootstrapMatchingEmail()
        {
            (await AdoptAsync(BootstrapAdminEmail, "First Admin")).User.IsAdmin.ShouldBeTrue();
            var laterEmail = $"proxy.later-{Guid.NewGuid():N}@approved.test";
            SetAdminEmail(laterEmail);

            var account = await AdoptAsync(laterEmail, "Later Person");

            account.User.Email.ShouldBe(laterEmail);
            account.User.Access.ShouldBe(UserAccess.Approved);
            account.User.IsAdmin.ShouldBeFalse();
            account.User.AccessChangedAt.ShouldBeNull();
        }

        // The setting is read on every adopt, so a running server picks up a change.
        private void SetAdminEmail(string email) =>
            Factory.Services.GetRequiredService<IConfiguration>()[IUserDirectory.ADMIN_EMAIL_SETTING] = email;

        private async Task<ProxyAccount> AdoptAsync(string email, string? name)
        {
            using var scope = Factory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<IUserDirectory>().AdoptByEmailAsync(email, name);
        }
    }
}