using System.Net;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages;

// The host has no team directory, so a team grant gives nothing while an email grant still works (C1, D17).
[TestFixture]
public class PageAccessDirectoryOffTests : ApiTestFixture
{
    [Test]
    public async Task Open_WhenTheDirectoryIsOff_ShouldIgnoreTeams()
    {
        var byTeam = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "off-team");
        var byEmail = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "off-email");
        await TeamSeed.PageLevelAsync(Factory, byTeam, Visibility.Named);
        await TeamSeed.PageLevelAsync(Factory, byEmail, Visibility.Named);
        await TeamSeed.PageGrantAsync(Factory, byTeam, await TeamSeed.GroupAsync(Factory, "Payments", TestUser.Alex.Email), DeckViewerAccess.Write);
        await TeamSeed.PagePersonAsync(Factory, byEmail, TestUser.Alex.Email);

        using var email = await ClientFor(TestUser.Alex).GetAsync($"/api/pages/{byEmail}");
        using var team = await ClientFor(TestUser.Alex).GetAsync($"/api/pages/{byTeam}");

        email.StatusCode.ShouldBe(HttpStatusCode.OK);
        team.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
