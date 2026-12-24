using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Teams;

// The team routes with no team directory set up (D17): the teams of earlier syncs are still stored.
[TestFixture]
public class TeamRoutesDirectoryOffTests : ApiTestFixture
{
    [Test]
    public async Task Search_WhenNoDirectoryIsSetUp_ShouldAnswerNoDirectoryAndNoTeams()
    {
        await TeamSeed.GroupAsync(Factory, "Payments platform");

        var view = await Client.GetFromJsonAsync<JsonElement>("/api/teams?query=pay");

        view.GetProperty("directory").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("teams").GetArrayLength().ShouldBe(0);
    }
}
