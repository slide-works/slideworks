using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

[TestFixture]
public class GroupMembershipTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    [Test]
    public async Task GroupIdsOf_WhenAMemberIsRemovedOrTheGroupIsDeleted_ShouldLeaveItOut()
    {
        const string email = "lena@team.example";
        var first = await TeamSeed.GroupAsync(Factory, "Payments platform", email, "other@team.example");
        var second = await TeamSeed.GroupAsync(Factory, "Payments support", email);
        var removed = await TeamSeed.GroupAsync(Factory, "Left", email);
        var deleted = await TeamSeed.GroupAsync(Factory, "Disbanded", email);
        await TeamSeed.RemoveMemberAsync(Factory, removed, email);
        await TeamSeed.DeleteGroupAsync(Factory, deleted);

        (await GroupIdsAsync(Factory, "  Lena@Team.Example ")).ShouldBe([first, second], ignoreOrder: true);
        (await GroupIdsAsync(Factory, null)).ShouldBeEmpty();
        (await GroupIdsAsync(Factory, "nobody@team.example")).ShouldBeEmpty();

        await TeamSeed.ReviveGroupAsync(Factory, deleted);
        await TeamSeed.AddMemberAsync(Factory, removed, email);

        (await GroupIdsAsync(Factory, email)).ShouldBe([first, second, removed, deleted], ignoreOrder: true);
    }

    [Test]
    public async Task Members_WhenComposedIntoAQuery_ShouldHoldOnlyLiveMemberships()
    {
        var group = await TeamSeed.GroupAsync(Factory, "Composed", "kept@team.example", "gone@team.example");
        await TeamSeed.RemoveMemberAsync(Factory, group, "gone@team.example");
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var membership = scope.ServiceProvider.GetRequiredService<IGroupMembership>();
        var members = membership.Members;
        var mine = membership.GroupIdsOf("kept@team.example");

        var emails = await members.Where(m => m.GroupId == group).Select(m => m.Email).ToListAsync();
        var names = await db.DirectoryGroups.Where(g => mine.Contains(g.Id)).Select(g => g.Name).ToListAsync();

        emails.ShouldBe(["kept@team.example"]);
        names.ShouldBe(["Composed"]);
    }

    [Test]
    public async Task GroupIdsOf_WhenTheDirectoryIsOff_ShouldBeEmpty()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            await using var off = TestAppFactory.Create(dbPath, Clock);
            await TeamSeed.GroupAsync(off, "Still stored", "lena@team.example");

            var ids = await GroupIdsAsync(off, "lena@team.example");
            await using var scope = off.Services.CreateAsyncScope();
            var members = await scope.ServiceProvider.GetRequiredService<IGroupMembership>().Members.ToListAsync();

            ids.ShouldBeEmpty();
            members.ShouldBeEmpty();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static async Task<List<string>> GroupIdsAsync(WebApplicationFactory<ApiMarker> factory, string? email)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IGroupMembership>().GroupIdsOf(email).ToListAsync();
    }
}
