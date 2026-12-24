using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages;

// IPageCommands.SetVisibilityAsync's own rules, which create_page and update_page rely on.
[TestFixture]
public class PageVisibilityServiceTests : ApiTestFixture
{
    [Test]
    public async Task SetVisibilityAsync_WhenNamed_ShouldRefuse()
    {
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName());

        await Should.ThrowAsync<BadRequestException>(() => SetAsync(TestUser.Sam, page, Visibility.Named, confirm: true));

        (await StoredAsync(page)).Visibility.ShouldBe(Visibility.Private);
    }

    [Test]
    public async Task SetVisibilityAsync_WhenNotOwner_ShouldRefuseNotOwner()
    {
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName(), visibility: Visibility.Public);

        var refused = await Should.ThrowAsync<PageRefusedException>(() => SetAsync(TestUser.Alex, page, Visibility.Private, confirm: true));

        refused.Code.ShouldBe(PageErrorCodes.NOT_OWNER);
        (await StoredAsync(page)).Visibility.ShouldBe(Visibility.Public);
    }

    [Test]
    public async Task SetVisibilityAsync_WhenLeavingPublic_ShouldWaitForConfirmThenTakeOwnPlaybooksWithIt()
    {
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName(), visibility: Visibility.Public);
        var playbook = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName(), visibility: Visibility.Public);
        await PlaybookRowSeed.PartsAsync(Factory, playbook, new PlaybookSeedPart(page, "Page"));

        var asked = await SetAsync(TestUser.Sam, page, Visibility.Private, confirm: false);
        var unsaved = await StoredAsync(page);
        var done = await SetAsync(TestUser.Sam, page, Visibility.Private, confirm: true);

        asked.Applied.ShouldBeFalse();
        (unsaved.Visibility, unsaved.VisibilityChangedAt).ShouldBe((Visibility.Public, null));
        done.Applied.ShouldBeTrue();
        done.PlaybooksMadePrivate.Select(p => p.Id).ShouldBe([playbook]);
        var saved = await StoredAsync(page);
        (saved.Visibility, saved.VisibilityChangedAt, saved.Revision).ShouldBe((Visibility.Private, Clock.GetUtcNow(), 1L));
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Playbooks.AsNoTracking().SingleAsync(p => p.Id == playbook)).Visibility.ShouldBe(Visibility.Private);
    }

    [Test]
    public async Task SetVisibilityAsync_WhenSameAsNow_ShouldApplyAndWriteNothing()
    {
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName());

        var answer = await SetAsync(TestUser.Sam, page, Visibility.Private, confirm: false);

        answer.Applied.ShouldBeTrue();
        (await StoredAsync(page)).VisibilityChangedAt.ShouldBeNull();
    }

    private async Task<PageVisibilityView> SetAsync(TestUser person, string id, Visibility visibility, bool confirm)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, person);
        return await scope.ServiceProvider.GetRequiredService<IPageCommands>()
            .SetVisibilityAsync(new Playbooks.PlaybookTestActor(user.Id, user.Email), id, visibility, confirm);
    }

    private async Task<Features.Pages.Data.PageRecord> StoredAsync(string id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Pages.AsNoTracking().SingleAsync(p => p.Id == id);
    }

    private static string ShortName() => "v" + Guid.NewGuid().ToString("N")[..13];
}
