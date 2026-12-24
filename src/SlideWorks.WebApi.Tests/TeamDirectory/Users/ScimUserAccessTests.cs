using System.Net;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Features.OAuth.Stores;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;
using static SlideWorks.WebApi.Tests.TeamDirectory.Users.ScimUsersCalls;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Users;

// What active does to a person (C4, D15), beside what an admin does to the same one. Ada is the only admin throughout.
[TestFixture]
public class ScimUserAccessTests : ApiTestFixture
{
    private readonly AfterReadGate _read = new("Users");
    private ScimClient _scim = null!;

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.ConfigureAppDbContext(options => options.AddInterceptors(_read));

    [OneTimeSetUp]
    public void OpenScim() => _scim = Scim(Factory.Services);

    [OneTimeTearDown]
    public void CloseScim() => _scim.Dispose();

    [TearDown]
    public void LetReadsThrough() => _read.Release();

    [Test]
    public async Task Patch_WhenActiveIsFalseForTheOnlyAdmin_ShouldRefuseAndChangeNothing()
    {
        using var me = await Client.GetAsync("/api/me");
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        var ada = await IdOfAsync(TestUser.Ada.Email);
        var token = await IssueTokenAsync(Guid.Parse(ada));

        using var patch = await _scim.PatchAsync($"Users/{ada}", Replace("active", false));
        using var put = await _scim.PutAsync($"Users/{ada}", new { userName = TestUser.Ada.Email, displayName = "Someone Else", active = false });

        foreach (var response in new[] { patch, put })
        {
            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            (await ScimClient.ReadAsync(response)).GetProperty("detail").GetString().ShouldBe("This is the only admin.");
        }
        var row = await AdminRowAsync(Client, ada);
        row.GetProperty("access").GetString().ShouldBe("approved");
        row.GetProperty("isAdmin").GetBoolean().ShouldBeTrue();
        (await _scim.UserAsync(ada)).GetProperty("displayName").GetString().ShouldBe(TestUser.Ada.Name);
        (await IsLiveAsync(token)).ShouldBeTrue();
    }

    // As after an admin's revoke: approving the person again must not bring their agents' tokens back to life.
    [Test]
    public async Task Patch_WhenActiveIsFalse_ShouldEndTheirAgentTokensForGood()
    {
        var id = await _scim.CreateAsync(NewEmail());
        var token = await IssueTokenAsync(Guid.Parse(id));
        (await IsLiveAsync(token)).ShouldBeTrue();

        (await _scim.SetActiveAsync(id, false)).ShouldBeFalse();
        await AdminDoesAsync(Client, id, "approve");

        (await IsLiveAsync(token)).ShouldBeFalse();
    }

    [Test]
    public async Task Patch_WhenActiveIsTrue_ShouldApproveAPendingPerson()
    {
        var id = await PendingAsync();

        (await _scim.SetActiveAsync(id, true)).ShouldBeTrue();

        (await AdminRowAsync(Client, id)).GetProperty("access").GetString().ShouldBe("approved");
    }

    [TestCase("reject")]
    [TestCase("approve", "revoke")]
    public async Task Patch_WhenActiveIsTrue_ShouldNotBringBackSomeoneAnAdminRejected(params string[] admin)
    {
        var id = await PendingAsync();
        foreach (var action in admin)
        {
            await AdminDoesAsync(Client, id, action);
        }

        // Turning them off in between must not make the rejection the directory's to undo.
        (await _scim.SetActiveAsync(id, false)).ShouldBeFalse();
        (await _scim.SetActiveAsync(id, true)).ShouldBeFalse();

        (await AdminRowAsync(Client, id)).GetProperty("access").GetString().ShouldBe("rejected");
    }

    [Test]
    public async Task Patch_WhenAnAdminRevokedAfterTheDirectoryTurnedThemOff_ShouldNotBringThemBack()
    {
        var id = await _scim.CreateAsync(NewEmail());
        (await _scim.SetActiveAsync(id, false)).ShouldBeFalse();
        await AdminDoesAsync(Client, id, "approve");
        await AdminDoesAsync(Client, id, "revoke");

        (await _scim.SetActiveAsync(id, true)).ShouldBeFalse();
    }

    // The sync has read the person, still pending, when the admin turns them down.
    [TestCase(true)]
    [TestCase(false)]
    public async Task Patch_WhenAnAdminRejectsBetweenTheReadAndTheWrite_ShouldStayRejected(bool active)
    {
        var id = await PendingAsync();
        _read.Arm();
        var patching = _scim.SetActiveAsync(id, active);
        await _read.EnteredAsync();
        await AdminDoesAsync(Client, id, "reject");
        _read.Release();

        (await patching).ShouldBeFalse();
        (await _scim.SetActiveAsync(id, true)).ShouldBeFalse();
    }

    private async Task<string> PendingAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var person = await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.NewPending());
        return person.Id.ToString();
    }

    private async Task<string> IdOfAsync(string email)
    {
        using var response = await _scim.GetAsync($"Users?filter={Uri.EscapeDataString($"userName eq \"{email}\"")}");
        return (await ScimClient.ReadAsync(response)).GetProperty("Resources")[0].GetProperty("id").GetString()!;
    }

    private async Task<string> IssueTokenAsync(Guid presenter)
    {
        using var scope = Factory.Services.CreateScope();
        var client = await scope.ServiceProvider.GetRequiredService<IOAuthClients>().RegisterAsync(new ClientRegistration("Claude", ["http://127.0.0.1:33418/callback"]));
        var resource = scope.ServiceProvider.GetRequiredService<IPublicUrls>().Mcp;
        var tokens = await scope.ServiceProvider.GetRequiredService<IAgentTokens>().IssueAsync(new CodeGrant(client.ClientId, presenter, "decks", resource));
        return tokens.AccessToken;
    }

    private async Task<bool> IsLiveAsync(string token)
    {
        using var scope = Factory.Services.CreateScope();
        var resource = scope.ServiceProvider.GetRequiredService<IPublicUrls>().Mcp;
        return await scope.ServiceProvider.GetRequiredService<IAgentTokens>().ValidateAsync(token, resource) != null;
    }
}
