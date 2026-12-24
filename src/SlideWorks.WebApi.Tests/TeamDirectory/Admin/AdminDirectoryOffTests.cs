using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Admin;

[TestFixture]
public class AdminDirectoryOffTests : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Ada;

    [Test]
    public async Task AdminDirectory_WhenTheDirectoryIsOff_ShouldMatchItsSampleAndSayNothingElse()
    {
        await TeamSeed.GroupAsync(Factory, "Design", "sam@team.example");
        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Failed, Clock.GetUtcNow(), "Old news.");

        var view = await Client.GetFromJsonAsync<JsonElement>("/api/admin/directory");

        JsonShape.AssertMatches(view, "admin-directory.json", ScreenShapes.AdminDirectory);
        view.GetRawText().ShouldBe("""{"state":"off","name":null,"teams":0,"people":0,"lastSynced":null,"nextSync":null,"problem":null,"runs":[]}""");
    }
}
