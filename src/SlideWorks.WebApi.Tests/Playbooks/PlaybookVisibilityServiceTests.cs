using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// IPlaybookVisibility.SetAsync's own rules. No route calls it: the share dialog saves through the sharing route.
[TestFixture]
public class PlaybookVisibilityServiceTests : ApiTestFixture
{
    [Test]
    public async Task SetAsync_WhenNamed_ShouldRefuse()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());

        await Should.ThrowAsync<BadRequestException>(() => SetAsync(TestUser.Sam, id, Visibility.Named));

        (await StoredAsync(id)).ShouldBe(Visibility.Private);
    }

    [Test]
    public async Task SetAsync_WhenNotOwner_ShouldRefuseNotOwner()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName(), visibility: Visibility.Public);

        var refused = await Should.ThrowAsync<PlaybookRefusedException>(() => SetAsync(TestUser.Alex, id, Visibility.Private));

        refused.Code.ShouldBe(PlaybookErrorCodes.NOT_OWNER);
        (await StoredAsync(id)).ShouldBe(Visibility.Public);
    }

    [Test]
    public async Task SetAsync_WhenPublicWithAPrivatePage_ShouldRefuseUnlessToldToPublishIt()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName(), name: "Mine");
        await PlaybookRowSeed.PartsAsync(Factory, id, PlaybookSeedPart.Prompt(), PlaybookSeedPart.Page(page, "Mine"));

        var refused = await Should.ThrowAsync<PlaybookRefusedException>(() => SetAsync(TestUser.Sam, id, Visibility.Public));
        var stayed = await StoredAsync(id);
        await SetAsync(TestUser.Sam, id, Visibility.Public, makePagesPublic: true);

        refused.Code.ShouldBe(PlaybookErrorCodes.PRIVATE_PAGES);
        stayed.ShouldBe(Visibility.Private);
        (await StoredAsync(id)).ShouldBe(Visibility.Public);
        (await PageLevelAsync(page)).ShouldBe(Visibility.Public);
    }

    private async Task SetAsync(TestUser person, string id, Visibility visibility, bool makePagesPublic = false)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, person);
        await scope.ServiceProvider.GetRequiredService<IPlaybookVisibility>()
            .SetAsync(new PlaybookTestActor(user.Id, user.Email), id, visibility, makePagesPublic);
    }

    private async Task<Visibility> StoredAsync(string id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (await db.Playbooks.AsNoTracking().SingleAsync(p => p.Id == id)).Visibility;
    }

    private async Task<Visibility> PageLevelAsync(string id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (await db.Pages.AsNoTracking().SingleAsync(p => p.Id == id)).Visibility;
    }

    private static string ShortName() => "v" + Guid.NewGuid().ToString("N")[..13];
}
