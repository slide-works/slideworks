using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// Sam owns every playbook; Alex is the person it is shared with or not; Mira is a stranger.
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
    public async Task VisibleTo_WhenNamedViewer_ShouldIncludeIt()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "named-one", access: DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);

        (await VisibleIdsAsync(TestUser.Alex)).ShouldContain(id);
        (await FindAsync(TestUser.Alex, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenLinkViewerWithRow_ShouldIncludeItAndWithoutRowNot()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "link-one", access: DeckSharing.Link);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);

        (await VisibleIdsAsync(TestUser.Alex)).ShouldContain(id);
        (await VisibleIdsAsync(TestUser.Mira)).ShouldNotContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenStranger_ShouldNotIncludeAPrivateOrNamedOne()
    {
        var priv = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "stranger-priv");
        var named = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "stranger-named", access: DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, named, TestUser.Alex.Email);

        var visible = await VisibleIdsAsync(TestUser.Mira);

        visible.ShouldNotContain(priv);
        visible.ShouldNotContain(named);
        (await FindAsync(TestUser.Mira, named)).ShouldBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenDeleted_ShouldBeVisibleToNobody()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "deleted-one", access: DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        await PlaybookRowSeed.DeletedAsync(Factory, id);

        (await FindAsync(TestUser.Sam, id)).ShouldBeNull();
        (await FindAsync(TestUser.Alex, id)).ShouldBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenPrivateWithViewerRow_ShouldNotShowItToTheViewer()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "private-row", access: DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        await PlaybookRowSeed.AccessAsync(Factory, id, DeckSharing.Private);

        (await FindAsync(TestUser.Alex, id)).ShouldBeNull();
        (await FindAsync(TestUser.Sam, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenViewerRowEmailHasOtherCase_ShouldMatchAfterNormalising()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "case-one", access: DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email.ToUpperInvariant());

        (await FindAsync(TestUser.Alex, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task CanEdit_WhenAgentOfOwner_ShouldBeTrue()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "edit-one", access: DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        var sam = await ActorAsync(TestUser.Sam);
        var agent = sam with { Agent = true };
        var alex = await ActorAsync(TestUser.Alex);

        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPlaybookAccess>();
        var record = (await access.FindVisibleAsync(sam, id))!;

        access.CanEdit(agent, record).ShouldBeTrue();
        access.CanEdit(sam, record).ShouldBeTrue();
        access.CanEdit(alex, record).ShouldBeFalse();
        access.CanEdit(new PlaybookTestActor(null, null), record).ShouldBeFalse();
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
        return await access.VisibleTo(actor, ViewerEmails.Normalize(actor.Email!)).Select(p => p.Id).ToListAsync();
    }

    private async Task<object?> FindAsync(TestUser person, string id)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPlaybookAccess>().FindVisibleAsync(actor, id);
    }
}
