using System.Net;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using Previews = SlideWorks.WebApi.Features.Previews.ServerPreviews;

namespace SlideWorks.WebApi.Tests.ServerPreviews;

[TestFixture]
[CancelAfter(60000)]
public class PreviewSettingTests : ApiTestFixture
{
    [Test]
    [NeedsPostgres]
    public async Task Get_WhenOffAndOn_ShouldSaySo()
    {
        using var on = TestAppFactory.Create(TestAppFactory.NewDatabasePath(), Clock, new() { [Previews.SETTING] = "true" });
        using var onClient = on.CreateClient();
        onClient.DefaultRequestHeaders.Add(TestAuthScheme.HEADER, TestUser.Sam.Email);

        var off = await Client.GetStringAsync("/api/preview-setting");
        var answered = await onClient.GetStringAsync("/api/preview-setting");

        off.ShouldBe("""{"serverPreviews":false}""");
        answered.ShouldBe("""{"serverPreviews":true}""");
    }

    [TestCase("/api/preview-setting")]
    [TestCase("/api/previews/pv_0000000000")]
    public async Task Get_WhenSignedOut_ShouldBeUnauthorized(string route)
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await anonymous.GetAsync(route);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [TestCase("/api/previews/pv_0000000000")]
    [TestCase("/api/previews/pv_0000000000/slides/1/picture")]
    public async Task Get_WhenOff_ShouldBePreviewNotFound(string route)
    {
        using var response = await Client.GetAsync(route);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var body = JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync());
        body.GetProperty("error").GetString().ShouldBe("Preview not found");
    }
}
