using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// POST /api/admin/backups/test when the destination never answers.
[TestFixture(Silence.HeedingTheToken)]
[TestFixture(Silence.IgnoringTheToken)]
[TestFixture(Silence.OnDisposal)]
public class AdminBackupsTestDeadlineTests(Silence silence) : AdminBackupsFixture
{
    private SilentDestinations _destinations = null!;

    protected override void Configure(IServiceCollection services)
    {
        _destinations = new SilentDestinations(silence);
        services.Replace(ServiceDescriptor.Singleton<IBackupDestinationFactory>(_destinations));
    }

    [Test]
    public async Task Test_WhenTheDestinationNeverAnswers_ShouldSaySoAfterThirtySeconds()
    {
        var asking = Admin.PostAsJsonAsync($"{ROUTE}/test", S3Destination());
        await InTimeAsync(_destinations.Reached);

        Clock.Advance(TimeSpan.FromSeconds(29));
        asking.IsCompleted.ShouldBeFalse();
        Clock.Advance(TimeSpan.FromSeconds(1));

        await InTimeAsync(asking);
        var answer = await JsonAsync(await asking);
        answer.GetProperty("ok").GetBoolean().ShouldBeFalse();
        answer.GetProperty("message").GetString()
            .ShouldBe("The destination didn't answer within 30 seconds. Check the address and try again.");
    }

    // The limit is the test's own, so that a missing deadline fails here rather than hangs.
    private static async Task InTimeAsync(Task task) =>
        (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(30)))).ShouldBe(task);
}
