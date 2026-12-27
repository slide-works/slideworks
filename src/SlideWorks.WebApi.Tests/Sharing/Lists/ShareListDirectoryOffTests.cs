using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Lists;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing.Lists;

// IShareList with no team directory set up (D17): the rows of earlier syncs are still there.
[TestFixture]
public class ShareListDirectoryOffTests : ApiTestFixture
{
    [Test]
    public async Task CheckAsync_WhenTheDirectoryIsOff_ShouldRefuseANewTeam()
    {
        var team = await TeamSeed.GroupAsync(Factory, "Payments");
        await using var scope = Factory.Services.CreateAsyncScope();
        var list = scope.ServiceProvider.GetRequiredService<IShareList>();

        var refused = await Should.ThrowAsync<BadRequestException>(() => list.CheckAsync([], [new(team, DeckViewerAccess.Read)], null, [], []));

        refused.Message.ShouldBe("teams: no team directory is set up");
    }

    [Test]
    public async Task CheckAsync_WhenTheDirectoryIsOff_ShouldKeepAListedTeam()
    {
        var listed = new ShareTeam(await TeamSeed.GroupAsync(Factory, "Payments"), DeckViewerAccess.Read, 2);
        await using var scope = Factory.Services.CreateAsyncScope();
        var list = scope.ServiceProvider.GetRequiredService<IShareList>();

        var check = await list.CheckAsync([], [new(listed.Id, DeckViewerAccess.Write)], null, [], [listed]);

        check.Teams.ShouldBe([listed with { Access = DeckViewerAccess.Write }]);
    }

    [Test]
    public async Task ThroughAsync_WhenTheDirectoryIsOff_ShouldNameNoTeam()
    {
        var email = $"r-{Guid.NewGuid():N}@recipient.example";
        var team = await TeamSeed.GroupAsync(Factory, "Payments", email);
        var deck = await SharingApi.CreateDeckAsync(Client);
        await TeamSeed.DeckGrantAsync(Factory, deck, team);
        // A private deck names no team whatever the directory does.
        await SharingApi.PutOkAsync(Client, deck, "named", "someone@recipient.example");
        await using var scope = Factory.Services.CreateAsyncScope();

        var through = await scope.ServiceProvider.GetRequiredService<IShareList>().ThroughAsync(ShareKind.Deck, [deck], email);

        through.ShouldBeEmpty();
    }
}
