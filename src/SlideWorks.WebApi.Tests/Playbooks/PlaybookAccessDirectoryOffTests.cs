using System.Net;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// The host has no team directory, so a team grant gives nothing while an email grant still works (C1, D17).
[TestFixture]
public class PlaybookAccessDirectoryOffTests : ApiTestFixture
{
    [Test]
    public async Task Open_WhenTheDirectoryIsOff_ShouldIgnoreTeams()
    {
        var byTeam = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "off-team");
        var byEmail = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "off-email");
        await TeamSeed.PlaybookLevelAsync(Factory, byTeam, Visibility.Named);
        await TeamSeed.PlaybookLevelAsync(Factory, byEmail, Visibility.Named);
        await TeamSeed.PlaybookGrantAsync(Factory, byTeam, await TeamSeed.GroupAsync(Factory, "Payments", TestUser.Alex.Email), DeckViewerAccess.Write);
        await TeamSeed.PlaybookPersonAsync(Factory, byEmail, TestUser.Alex.Email);

        using var email = await ClientFor(TestUser.Alex).GetAsync($"/api/playbooks/{byEmail}");
        using var team = await ClientFor(TestUser.Alex).GetAsync($"/api/playbooks/{byTeam}");

        email.StatusCode.ShouldBe(HttpStatusCode.OK);
        team.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
