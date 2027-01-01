using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ShipLean.Backups;
using SlideWorks.WebApi.Features.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// POST /api/admin/backups/test: the destination is tried, and nothing is saved.
[TestFixture]
public class AdminBackupsTestConnectionTests : AdminBackupsFixture
{
    [Test]
    public async Task Test_WhenTheFolderCanBeWritten_ShouldBeOkAndSaveNothing()
    {
        var folder = NewFolder();

        var answer = await JsonAsync(await Admin.PostAsJsonAsync($"{ROUTE}/test", FolderDestination(folder)));

        answer.GetProperty("ok").GetBoolean().ShouldBeTrue(answer.GetProperty("message").GetString());
        (await Factory.Services.GetRequiredService<IBackupSettings>().ReadAsync(default)).ShouldBeNull();
    }

    [Test]
    public async Task Test_WhenTheFolderIsMissing_ShouldAnswerWhy()
    {
        var answer = await JsonAsync(await Admin.PostAsJsonAsync($"{ROUTE}/test", FolderDestination($"{NewFolder()}/nowhere/at/all")));

        answer.GetProperty("ok").GetBoolean().ShouldBeFalse();
        answer.GetProperty("message").GetString().ShouldNotBeNullOrWhiteSpace();
    }

    [Test]
    public async Task Test_WhenTheRulesRefuse_ShouldBe400()
    {
        (await RefusalAsync(await Admin.PostAsJsonAsync($"{ROUTE}/test", S3Destination(bucket: "Not A Bucket"))))
            .ShouldBe((HttpStatusCode.BadRequest, "A bucket name is 3 to 63 lowercase letters, digits, dots and hyphens, and starts and ends with a letter or digit."));
    }
}
