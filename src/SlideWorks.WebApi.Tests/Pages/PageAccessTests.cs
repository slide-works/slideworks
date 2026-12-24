using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Playbooks;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages;

// Sam owns every page; Alex and Mira are other signed-in people, who see a page only when it is Public.
[TestFixture]
public class PageAccessTests : ApiTestFixture
{
    [Test]
    public async Task VisibleTo_WhenPublicPageOfSomeoneElse_ShouldInclude()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "public-page", visibility: Visibility.Public);

        (await VisibleIdsAsync(TestUser.Alex)).ShouldContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenPrivatePageOfSomeoneElse_ShouldExcludeItAndKeepItForTheOwner()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "private-page");

        (await VisibleIdsAsync(TestUser.Mira)).ShouldNotContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldBeNull();
        (await VisibleIdsAsync(TestUser.Sam)).ShouldContain(id);
        (await FindAsync(TestUser.Sam, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task FindVisible_WhenPageDeleted_ShouldBeNull()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "gone-page", visibility: Visibility.Public);
        await PageRowSeed.DeletedAsync(Factory, id);

        (await FindAsync(TestUser.Sam, id)).ShouldBeNull();
        (await FindAsync(TestUser.Alex, id)).ShouldBeNull();
        (await VisibleIdsAsync(TestUser.Sam)).ShouldNotContain(id);
    }

    [Test]
    public async Task CanEdit_WhenOwnerOrAgentOfOwner_ShouldBeTrueAndOthersFalse()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "edit-page", visibility: Visibility.Public);
        var sam = await ActorAsync(TestUser.Sam);
        var alex = await ActorAsync(TestUser.Alex);

        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPageAccess>();
        var record = (await access.FindVisibleAsync(sam, id))!;

        (await access.CanEditAsync(sam, record)).ShouldBeTrue();
        access.IsOwner(sam, record).ShouldBeTrue();
        (await access.CanEditAsync(sam with { Agent = true }, record)).ShouldBeTrue();
        access.IsOwner(sam with { Agent = true }, record).ShouldBeTrue();
        (await access.CanEditAsync(alex, record)).ShouldBeFalse();
        access.IsOwner(alex, record).ShouldBeFalse();
        (await access.CanEditAsync(new PlaybookTestActor(null, null), record)).ShouldBeFalse();
        access.IsOwner(new PlaybookTestActor(null, null), record).ShouldBeFalse();
    }

    private async Task<PlaybookTestActor> ActorAsync(TestUser person)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, person);
        return new PlaybookTestActor(user.Id, user.Email);
    }

    private async Task<List<string>> VisibleIdsAsync(TestUser person)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPageAccess>().VisibleTo(actor).Select(p => p.Id).ToListAsync();
    }

    private async Task<object?> FindAsync(TestUser person, string id)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPageAccess>().FindVisibleAsync(actor, id);
    }
}
