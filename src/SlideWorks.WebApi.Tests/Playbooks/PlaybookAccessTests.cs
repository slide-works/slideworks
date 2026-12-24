using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// Sam owns every playbook; Alex and Mira are other signed-in people, who see a playbook only when it is Public.
[TestFixture]
public class PlaybookAccessTests : ApiTestFixture
{
    [Test]
    public async Task VisibleTo_WhenOwner_ShouldListOwnLiveOnly()
    {
        var mine = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "own-one");
        var gone = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "own-gone");
        await PlaybookRowSeed.DeletedAsync(Factory, gone);

        var visible = await VisibleIdsAsync(TestUser.Sam);

        visible.ShouldContain(mine);
        visible.ShouldNotContain(gone);
    }

    [Test]
    public async Task VisibleTo_WhenPublicPlaybookOfSomeoneElse_ShouldInclude()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "public-one", visibility: Visibility.Public);

        (await VisibleIdsAsync(TestUser.Alex)).ShouldContain(id);
        (await VisibleIdsAsync(TestUser.Mira)).ShouldContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenPrivatePlaybookOfSomeoneElse_ShouldExclude()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "private-one");

        (await VisibleIdsAsync(TestUser.Mira)).ShouldNotContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldBeNull();
        (await FindAsync(TestUser.Sam, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenDeleted_ShouldBeVisibleToNobody()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "deleted-one", visibility: Visibility.Public);
        await PlaybookRowSeed.DeletedAsync(Factory, id);

        (await FindAsync(TestUser.Sam, id)).ShouldBeNull();
        (await FindAsync(TestUser.Alex, id)).ShouldBeNull();
    }

    [Test]
    public async Task CanEdit_WhenAgentOfOwner_ShouldBeTrue()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "edit-one", visibility: Visibility.Public);
        var sam = await ActorAsync(TestUser.Sam);
        var agent = sam with { Agent = true };
        var alex = await ActorAsync(TestUser.Alex);

        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPlaybookAccess>();
        var record = (await access.FindVisibleAsync(sam, id))!;

        (await access.CanEditAsync(agent, record)).ShouldBeTrue();
        access.IsOwner(agent, record).ShouldBeTrue();
        (await access.CanEditAsync(sam, record)).ShouldBeTrue();
        access.IsOwner(sam, record).ShouldBeTrue();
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
        var access = scope.ServiceProvider.GetRequiredService<IPlaybookAccess>();
        return await access.VisibleTo(actor).Select(p => p.Id).ToListAsync();
    }

    private async Task<object?> FindAsync(TestUser person, string id)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPlaybookAccess>().FindVisibleAsync(actor, id);
    }
}
