using System.Net;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Groups;

// A host of its own: it holds more groups than one page may.
[TestFixture]
public class GroupListLimitTests : GroupsFixture
{
    [Test]
    public async Task List_WhenCountIsOver500_ShouldAnswer500()
    {
        for (var i = 0; i < 501; i++)
        {
            await CreateAsync($"Many {i}");
        }

        using var response = await Scim.GetAsync("Groups?count=1000");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var page = await ScimClient.ReadAsync(response);

        page.GetProperty("totalResults").GetInt32().ShouldBeGreaterThan(500);
        (page.GetProperty("itemsPerPage").GetInt32(), page.GetProperty("Resources").GetArrayLength()).ShouldBe((500, 500));
    }
}
