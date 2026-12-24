using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

[TestFixture]
public class DirectoryStatusTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config()) { [DirectorySettings.NAME] = "People finder" };

    [Test]
    public async Task ViewAsync_WhenTheNewestRunFailed_ShouldSayStaleWithTheLastGoodTime()
    {
        (await ViewAsync()).ShouldBe(new DirectoryView("People finder", null, false));
        var good = Clock.GetUtcNow().AddHours(-3);
        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Synced, good);
        await using var scope = Factory.Services.CreateAsyncScope();
        var lastRead = scope.ServiceProvider.GetRequiredService<IDisplayDates>().Ago(good);
        (await ViewAsync()).ShouldBe(new DirectoryView("People finder", lastRead, false));

        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Failed, good.AddHours(1), "The sync command ended with exit code 1.");

        (await ViewAsync()).ShouldBe(new DirectoryView("People finder", lastRead, true));

        // A running row is no news yet.
        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Running, good.AddHours(2));
        (await ViewAsync()).ShouldBe(new DirectoryView("People finder", lastRead, true));

        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Refused, good.AddHours(2), "Refused.");
        (await ViewAsync()).ShouldBe(new DirectoryView("People finder", lastRead, true));
    }

    private async Task<DirectoryView?> ViewAsync()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IDirectoryStatus>().ViewAsync();
    }
}
