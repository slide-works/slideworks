using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// The tab counts: what the caller can see, and nothing of anyone else's private things.
[TestFixture]
public class PlaybookCountsTests : ApiTestFixture
{
    [Test]
    public async Task Counts_WhenSomeAreAnothersPrivate_ShouldCountOnlyWhatTheCallerSees()
    {
        await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "private-one");
        await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "public-one", visibility: Visibility.Public);
        await PageRowSeed.PageAsync(Factory, TestUser.Sam, "private-page");

        var sam = await Client.GetFromJsonAsync<JsonElement>("/api/playbooks/counts");
        var alex = await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>("/api/playbooks/counts");

        sam.GetRawText().ShouldBe("""{"playbooks":2,"pages":1}""");
        alex.GetRawText().ShouldBe("""{"playbooks":1,"pages":0}""");
    }
}
