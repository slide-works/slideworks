using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

[TestFixture]
public class PlaybooksDatabaseTests : ApiTestFixture
{
    [Test]
    public async Task ShortName_WhenDuplicateAmongLive_ShouldBeRefusedByIndex()
    {
        await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "weekly-1");

        var second = () => PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "weekly-1");

        await second.ShouldThrowAsync<DbUpdateException>();
    }

    [Test]
    public async Task ShortName_WhenAnotherOwnerUsesIt_ShouldBeAllowed()
    {
        await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "weekly-2");

        var other = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Alex, "weekly-2");

        other.ShouldStartWith("pbk_");
    }

    [Test]
    public async Task ShortName_WhenFirstDeleted_ShouldAllowReuse()
    {
        var first = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "weekly-3");
        await PlaybookRowSeed.DeletedAsync(Factory, first);

        var second = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "weekly-3");

        second.ShouldNotBe(first);
    }

    [Test]
    public async Task Prompt_WhenEmpty_ShouldBeRefusedByCheck()
    {
        var empty = () => PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "no-prompt", prompt: "");

        await empty.ShouldThrowAsync<DbUpdateException>();
    }
}
