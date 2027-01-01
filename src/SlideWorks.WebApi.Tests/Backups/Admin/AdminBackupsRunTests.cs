using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Amazon.S3.Model;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// POST /api/admin/backups/run against the real package, to the S3 test server.
[TestFixture]
public class AdminBackupsRunTests : AdminBackupsFixture
{
    private Task<HttpResponseMessage> RunAsync() => Admin.PostAsync($"{ROUTE}/run", null);

    private async Task<JsonElement> FinishedRunAsync()
    {
        JsonElement run = default;
        await Bounded.UntilAsync(
            async () =>
            {
                run = (await ViewAsync()).GetProperty("runs")[0];
                return run.GetProperty("result").GetString() != "running";
            },
            "the backup run",
            TimeSpan.FromMinutes(2));
        return run;
    }

    [Test]
    public async Task Run_WhenPressed_ShouldBackUpToTheBucket()
    {
        var bucket = await S3Server.NewBucketAsync();
        await JsonAsync(await Admin.PutAsJsonAsync(ROUTE, Settings(S3Destination(
            bucket.Bucket, accessKeyId: bucket.AccessKey, secretKey: bucket.SecretKey, endpointUrl: bucket.ServiceUrl!.ToString()))));

        var view = await JsonAsync(await RunAsync());
        var run = await FinishedRunAsync();

        view.GetProperty("runs").GetArrayLength().ShouldBe(1);
        run.GetProperty("message").GetString().ShouldBeNull();
        run.GetProperty("result").GetString().ShouldBe("done");
        run.GetProperty("by").GetString().ShouldBe("Ada Brooks");
        run.GetProperty("scheduled").GetBoolean().ShouldBeFalse();
        using var client = S3Server.CreateClient(bucket);
        var stored = await client.ListObjectsV2Async(new ListObjectsV2Request { BucketName = bucket.Bucket });
        stored.S3Objects.ShouldHaveSingleItem().Key.ShouldStartWith("slideworks/database/");
    }

    [Test]
    public async Task Run_WhenNothingIsSaved_ShouldAskToSaveFirst()
    {
        (await RefusalAsync(await RunAsync()))
            .ShouldBe((HttpStatusCode.Conflict, "Save the backup settings first."));
    }

    [Test]
    public async Task Run_WhenLocked_ShouldAskToSaveFirst()
    {
        await SaveSettingsAsync();
        await LoseTheKeysAsync();

        (await RefusalAsync(await RunAsync()))
            .ShouldBe((HttpStatusCode.Conflict, "Save the backup settings first."));
        (await ViewAsync()).GetProperty("runs").GetArrayLength().ShouldBe(0);
    }
}
